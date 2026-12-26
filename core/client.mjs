import {createInterface} from 'node:readline'
import {once} from 'node:events'
export function connect(child){
  const pending=new Map(),ready=Promise.withResolvers()
  const lines=createInterface({input:child.stdout})
  let next=0
  child.stderr.pipe(process.stderr,{end:false})
  lines.on('line',line=>{
    let r
    try{r=JSON.parse(line)}catch{return}
    if(r.jsonrpc!=='2.0')return
    if(r.method==='ready')return ready.resolve()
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
