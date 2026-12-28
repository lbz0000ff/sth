import {posix,win32} from 'node:path'

const changing=new WeakSet()
const fileServices=new WeakMap()
// Cordis wraps service reads in fresh tracing proxies. Compare and cache by
// their underlying identity, but invoke methods through the traced service.
const identity=value=>value?.[Symbol.for('cordis.original')]??value

// Only the execution-enabled RC profile links this package. Keep the older
// DSH profile and read-only status calls independent of it.
async function filesFor(registry,handle){
  const {ExecHostFiles}=await import('@deepseek-ai/dsh-fs-exec-host')
  const key=identity(registry)
  if(!fileServices.has(key))fileServices.set(key,new ExecHostFiles(registry))
  return fileServices.get(key).files(handle)
}

function absolute(platform,path){
  if(typeof path!=='string'||path.includes('\0'))return false
  if(platform!=='win32')return posix.isAbsolute(path)
  // A rooted path without a drive still depends on the daemon's current drive.
  return win32.isAbsolute(path)&&win32.parse(path).root.length>1
}

function single(policy,session,host){
  const allowed=policy.allowedHosts(session)
  return allowed.length===1&&allowed[0].kind===host.kind&&allowed[0].id===host.id
}

export async function target(c,session,agent,params={},filesOf=filesFor){
  const policy=c.get('execHostPolicy'),registry=c.get('execHosts')
  const key=identity(session)
  if(!policy||!registry||identity(agent.session)!==key)throw Error('Execution routing unavailable')
  const alias=policy.localAlias
  function status(){
    const current=policy.currentHost(session)
    if(!single(policy,session,current))throw Error('Execution target not authorized. Select a target explicitly.')
    const hosts=[{handle:alias,displayName:'Local machine',local:true,platform:process.platform}]
    for(const {handle,displayName} of registry.list()){
      if(handle!==alias)hosts.push({handle,displayName,local:false})
    }
    // Keep reporting a disconnected target. Its absence from the registry
    // must never imply that the user selected the local machine.
    const selected=current.kind==='local'?null:{host:current.id,cwd:current.cwd}
    return {selected,hosts,ui:!!c.get('execHostOption')}
  }
  if(!Object.keys(params).length)return status()
  const local=params.local===true&&Object.keys(params).length===1
  if(!local&&(Object.keys(params).length!==2||typeof params.host!=='string'||
    !params.host||params.host===alias||typeof params.cwd!=='string'||!params.cwd))throw Error('Invalid execution target')
  function idle(){
    if(identity(c.get('execHostPolicy'))!==identity(policy)||identity(c.get('execHosts'))!==identity(registry))throw Error('Execution routing changed')
    if(c.get('agents').turnBoundaryOf(session).openTurnStartSeq!==null)throw Error('Session busy')
  }
  if(changing.has(key))throw Error('Execution target change in progress')
  changing.add(key)
  try{
    idle()
    const signal=AbortSignal.timeout(30000)
    let next={kind:'local'}
    if(!local){
      const id=registry.handle(params.host)
      registry.get(id)
      const {platform}=await registry.capabilities(id,{signal})
      if(!absolute(platform,params.cwd))throw Error('Expected an absolute directory on the selected host')
      const files=await filesOf(registry,id)
      const path=await files.resolve(params.cwd,{signal})
      if((await files.stat(path,signal))?.type!=='directory')throw Error('Expected an existing directory')
      const cwd=files.processPath(path)
      if(!absolute(platform,cwd))throw Error('Invalid resolved directory')
      next={kind:'exec-host',id,cwd}
      registry.get(id)
    }
    signal.throwIfAborted()
    idle()
    // DSH authorizes machines, not directories. For same-machine moves keep
    // the old directory until setCurrentHost has actually committed the move.
    // For a machine change revoke the previous grant first. If selection
    // fails, DSH rejects tool calls until the user makes an explicit choice.
    const same=single(policy,session,next)
    if(!same)policy.setAllowedHosts(session,[next])
    await policy.setCurrentHost(agent,next,signal)
    const current=policy.currentHost(session)
    if(!single(policy,session,next)||current.kind!==next.kind||current.id!==next.id||
      current.cwd!==next.cwd)throw Error('Execution target changed during selection')
    if(same)policy.setAllowedHosts(session,[next])
    return status()
  }finally{changing.delete(key)}
}
