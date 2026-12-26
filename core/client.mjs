import {createInterface} from 'node:readline'
import {once} from 'node:events'
export function connect(child,uiPort){
  let entry,driverReady=false
  const pending=new Map(),ready=Promise.withResolvers()
  const lines=createInterface({input:child.stdout})
  let next=0
  createInterface({input:child.stderr}).on('line',line=>{
    if(!uiPort&&!/https?:|token|secret|password|credential/i.test(line))console.error(line.slice(0,240))
  })
  lines.on('line',line=>{
    if(uiPort&&line.startsWith('dsh web: ')){
      const url=URL.parse(line.slice(9))
      if(url?.origin!=='http://127.0.0.1:'+uiPort||url.username||url.password)return ready.reject(Error('Invalid Web listener'))
      entry=url.href
      if(driverReady)ready.resolve()
      return
    }
    let r
    try{r=JSON.parse(line)}catch{return}
    if(r.jsonrpc!=='2.0')return
    if(r.method==='ready'){driverReady=true;if(!uiPort||entry)ready.resolve();return}
    const waiter=pending.get(r.id)
    if(!waiter)return
    pending.delete(r.id)
    if(r.error)waiter.reject(Error(r.error.message))
    else waiter.resolve(r.result)
  })
  const exit=once(child,'exit')
  function fail(){
    const e=Error('Core disconnected')
    ready.reject(e)
    for(const w of pending.values())w.reject(e)
    pending.clear()
  }
  exit.then(fail,fail)
  child.stdin.on('error',fail)
  return {
    ready:ready.promise,
    call(method,params={}){
      if(method==='ui-entry'){
        if(!entry)throw Error('UI disabled')
        return entry
      }
      const id=++next
      const w=Promise.withResolvers()
      pending.set(id,w)
      child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')
      return w.promise
    },
    async close(){
      child.stdin.end()
      const timer=setTimeout(()=>child.kill(),5000)
      try{await exit}finally{clearTimeout(timer)}
    },
  }
}
