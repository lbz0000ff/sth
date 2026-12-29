// Platform-neutral JSON-RPC client. Transports own framing, authentication and reconnect.
// Scope history within a transport authenticated separately by SSH.
// Legacy v1 hosts omit the id. Never silently downgrade an active connection.
export function coreIdentity(value){
  if(value===undefined)return null
  if(typeof value!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value))throw Error('Invalid Core identity')
  return value
}
export function client(send,onEvent){
  let serial=0,sessionId,closed=false
  const pending=new Map()
  function call(method,params={}){
    if(closed)return Promise.reject(Error('disconnected'))
    const id=++serial
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('timeout'))},15000)
      pending.set(id,{resolve,reject,timer})
      try{send({jsonrpc:'2.0',id,method,params:{...params,sessionId:sessionId??params.sessionId}})}
      catch(e){clearTimeout(timer);pending.delete(id);reject(e)}
    })
  }
  return {
    call,
    async hello(resume){
      const result=await call('hello',{...resume,version:1,product:'telemono'})
      if(result.version!==1||!['telemono-core','project8443-core'].includes(result.backend)||!result.sessionId)throw Error('incompatible')
      sessionId=result.sessionId
      return result
    },
    receive(frame){
      if(closed||frame.jsonrpc!=='2.0')return
      if(frame.method){onEvent(frame);return}
      const w=pending.get(frame.id)
      if(!w)return
      pending.delete(frame.id)
      clearTimeout(w.timer)
      if(frame.error)w.reject(Error(frame.error.code===-32001?'Core changed':'rejected'))
      else w.resolve(frame.result)
    },
    close(){
      closed=true
      for(const w of pending.values()){clearTimeout(w.timer);w.reject(Error('disconnected'))}
      pending.clear()
    }
  }
}

// open(receive, lost) returns a connected transport with send(frame) and close().
// Deliver incoming frames asynchronously. Each reconnect gets a new transport.
export function retryDelay(reason,attempt,random=Math.random()){
  if(!['timeout','transport'].includes(reason)||!Number.isSafeInteger(attempt)||attempt<0||
    !Number.isFinite(random)||random<0||random>1)return null
  const cap=attempt>=6?30000:500*2**attempt
  return Math.floor(cap*(0.5+0.5*random))
}

export function sessionLink(emit,open){
  let active,api,coreId,sessionId,cursor,retry,heartbeat,stopped=false,attempt=0,ready=false
  function connect(){
    if(stopped)return
    const token=active={}
    function lost(error){
      if(active!==token)return
      active=null
      ready=false
      clearInterval(heartbeat)
      api.close()
      token.transport?.close()
      if(stopped)return
      const reason=['Core changed','Invalid Core identity'].includes(error?.message)?'identity':
        error?.message==='incompatible'?'incompatible':error?.message==='timeout'?'timeout':'transport'
      const delay=retryDelay(reason,attempt++)
      emit('offline',delay===null?reason:undefined)
      if(!stopped&&delay!==null)retry=setTimeout(connect,delay)
    }
    function apply(page,reset=false){
      if(!reset&&page.start!==cursor)return lost()
      cursor=page.seq
      emit('page',{...page,reset,sessionId})
    }
    const early=[]
    function notify(frame){
      if(active!==token)return
      if(!ready)return early.push(frame)
      if(frame.method==='session.delta'){
        if(frame.params.sessionId!==sessionId)return lost()
        apply(frame.params)
      }else if(frame.method==='tasks.changed')emit('tasks',frame.params)
    }
    const rpc=api=client(frame=>token.transport.send(frame),notify)
    try{
      token.transport=open(frame=>{if(active===token)rpc.receive(frame)},lost)
    }catch{return lost()}
    async function ping(){
      const start=performance.now()
      try{
        await rpc.call('ping')
        if(active!==token)return
        attempt=0
        emit('online',Math.round(performance.now()-start))
      }catch(error){lost(error)}
    }
    rpc.hello({sessionId,cursor,coreId:coreId??undefined}).then(r=>{
      if(active!==token)return
      const identity=coreIdentity(r.coreId)
      if(coreId!==undefined&&identity!==coreId)throw Error('Core changed')
      coreId=identity
      emit('identity',coreId)
      sessionId=r.sessionId
      emit('backend',r.backend)
      apply(r.page,r.reset)
      if(active!==token)return
      ready=true
      for(const frame of early)notify(frame)
      if(active!==token)return
      void ping()
      heartbeat=setInterval(ping,20000)
    }).catch(lost)
  }
  connect()
  return {
    call(method,params){
      if(!ready||!['prompt','history','search','tasks'].includes(method))throw Error('unavailable')
      return api.call(method,params)
    },
    close(){
      stopped=true
      ready=false
      clearTimeout(retry)
      clearInterval(heartbeat)
      api?.close()
      const prev=active
      active=null
      prev?.transport?.close()
    }
  }
}
