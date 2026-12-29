import {createInterface} from 'node:readline'
import {request,dataRoot} from '../core/local.mjs'

const root=dataRoot()
let coreId
const call=(method,params)=>request(root,method,params,coreId)
const write=frame=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...frame})+'\n')
const lines=createInterface({input:process.stdin})
let sessionId, cursor, timer, lastTasks, nextTasks=0, closed=false, fastUntil=0
let syncing=false,wake=false
function schedule(now=false){
  if(closed)return
  if(syncing){wake ||= now;return}
  clearTimeout(timer)
  timer=setTimeout(sync,now||wake?0:Date.now()<fastUntil?300:1700)
  wake=false
}
async function sync(){
  syncing=true
  try{
    const s=await call('status')
    if(s.coreId!==coreId||s.sessionId!==sessionId||s.seq<cursor)throw Error()
    while(s.seq>cursor){
      const page=await call('history',{after:cursor})
      if(page.start!==cursor||page.seq<=cursor)throw Error()
      cursor=page.seq
      if(!write({method:'session.delta',params:{sessionId,...page}}))await new Promise(resolve=>process.stdout.once('drain',resolve))
      if(page.turns.length)fastUntil=0
    }
    if(Date.now()>=nextTasks){
      const value=await call('tasks')
      const key=JSON.stringify(value)
      if(key!==lastTasks)write({method:'tasks.changed',params:value})
      lastTasks=key
      nextTasks=Date.now()+5000
    }
    syncing=false
    schedule()
  }catch{process.exit(1)}
}
async function dispatch(method,p){
  if(method==='hello'){
    if(sessionId||p.version!==1)throw Error()
    const status=await call('status')
    if(typeof status.web!=='boolean')throw Error()
    coreId=status.coreId
    if(p.coreId!==undefined&&p.coreId!==coreId)throw Error('Core changed')
    const after=p.sessionId===status.sessionId&&Number.isSafeInteger(p.cursor)&&p.cursor>=0&&p.cursor<=status.seq?p.cursor:undefined
    const page=await call('history',{after})
    sessionId=status.sessionId
    cursor=page.seq
    schedule(true)
    return {version:1,backend:p.product==='telemono'?'telemono-core':'project8443-core',capabilities:['history','prompt','tasks','search'],coreId,sessionId,reset:after===undefined,page}
  }
  if(!sessionId||p.sessionId!==sessionId)throw Error()
  if(method==='ping')return {ok:true}
  if(method==='prompt'&&typeof p.requestId==='string'&&typeof p.text==='string'){
    const result=await call('prompt',{text:p.text,requestId:p.requestId})
    fastUntil=Date.now()+60000
    schedule(true)
    return result
  }
  if(method==='history'&&Number.isSafeInteger(p.after)&&p.after>=0)return call('history',{after:p.after})
  if(method==='search'&&typeof p.query==='string')return call('search',{query:p.query})
  if(method==='tasks')return call('tasks')
  throw Error()
}
lines.on('close',()=>{closed=true;clearTimeout(timer);process.exit(0)})
let queue=Promise.resolve(),queued=0
lines.on('line',line=>{
  if(line.length>262144||++queued>32)process.exit(1)
  queue=queue.then(async()=>{
    let id=null
    try{
      const req=JSON.parse(line)
      if(req.jsonrpc!=='2.0'||!Number.isSafeInteger(req.id))throw Error()
      id=req.id
      write({id,result:await dispatch(req.method,req.params||{})})
    }catch(error){
      const code=error?.message==='Core changed'?-32001:-32000
      write({id,error:{code,message:'Request rejected or Core unavailable'}})
    }
    finally{queued--}
  })
})
