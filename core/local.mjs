import {createServer,createConnection} from 'node:net'
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {mkdir,readFile,writeFile,realpath} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {existsSync} from 'node:fs'
import {homedir} from 'node:os'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {setTimeout as sleep} from 'node:timers/promises'
import {sourcePath,doctor} from './adapter.mjs'
import {launch} from './boot.mjs'
import {deviceIdentity} from './device.mjs'
import {connect} from './client.mjs'

function address(root){
  const hash=createHash('sha256').update(root).digest('hex').slice(0,32)
  if(process.platform==='win32')return '\\\\.\\pipe\\project8443-'+hash
  if(process.platform==='linux')return '\0project8443-'+hash
  return join(root,'local.sock')
}
export async function serve(root,source,fixture=false,uiPort,ssh=[]){
  if(uiPort!==undefined&&(!Number.isInteger(uiPort)||uiPort<1024||uiPort>65535))throw Error('Invalid UI port')
  await mkdir(root,{recursive:true,mode:0o700})
  root=await realpath(root)
  const key=randomBytes(32).toString('hex')
  let api,coreId,closing=false
  const clients=new Set()
  const server=createServer(socket=>{
    clients.add(socket)
    socket.once('close',()=>clients.delete(socket))
    socket.on('error',()=>{})
    socket.setTimeout(45000,()=>socket.destroy())
    let buf=''
    socket.setEncoding('utf8')
    socket.on('data',async chunk=>{
      buf+=chunk
      if(buf.length>262144)return socket.destroy()
      if(!buf.includes('\n'))return
      socket.pause()
      try{
        const req=JSON.parse(buf)
        if(!api||req.key!==key)return socket.destroy()
        if(req.coreId!==undefined&&req.coreId!==coreId)throw Error('Core changed')
        const result=await api.call(req.method,req.params)
        if(req.method==='status')result.coreId=coreId
        socket.end(JSON.stringify({result}))
      }catch{socket.end(JSON.stringify({error:'Core request failed'}))}
    })
  })
  server.listen(address(root))
  await once(server,'listening')
  let child
  async function close(){
    if(closing)return
    closing=true
    for(const c of clients)c.destroy()
    server.close()
    await api?.close()
  }
  try{
    coreId=await deviceIdentity(root)
    child=await launch(root,source,fixture,uiPort,ssh)
    api=connect(child,uiPort)
    child.once('exit',()=>{if(!closing){process.exitCode=1;void close()}})
    const timeout=setTimeout(()=>child.kill(),60000)
    try{await api.ready}finally{clearTimeout(timeout)}
    await writeFile(join(root,'local.key'),key,{mode:0o600})
    return {close}
  }catch(e){await close();throw e}
}
export async function request(root,method,params,coreId){
  root=await realpath(root)
  const key=await readFile(join(root,'local.key'),'utf8')
  const socket=createConnection(address(root))
  socket.setTimeout(45000,()=>socket.destroy(Error('Core timeout')))
  try{
    await once(socket,'connect')
    socket.write(JSON.stringify({key,method,params,coreId})+'\n')
    let data=''
    socket.setEncoding('utf8')
    for await(const part of socket)data+=part
    const result=JSON.parse(data)
    if(result.error)throw Error(result.error)
    return result.result
  }finally{socket.destroy()}
}
export function dataRoot(env=process.env,home=homedir()){
  const legacy=join(home,'.project8443')
  return resolve(env.TELEMONO_HOME||env.PROJECT8443_HOME||(existsSync(legacy)?legacy:join(home,'.telemono')))
}
export async function cli([command,...args]){
  if(command==='doctor'){
    const report=await doctor(sourcePath(),args.includes('--ui'),args.includes('--execution'),args.includes('--fixture'))
    console.log(JSON.stringify(report,null,2))
    if(report.issues.length)process.exitCode=1
    return
  }
  if(command==='inspect'){
    if(!args[0])throw Error('telemono inspect PATH_TO_PACKAGE_JSON [host] [device]')
    const {inspect}=await import('../plugins/inspect.mjs')
    console.log(JSON.stringify(await inspect(...args),null,2))
    return
  }
  const root=dataRoot()
  const call=(method,params)=>request(root,method,params)
  if(command==='device'&&args.length===1&&args[0]==='id'){
    console.log(await deviceIdentity(root))
    return
  }
  if(command==='device'&&args[0]==='relay'&&args.length===1)return (await import('./device-relay.mjs')).relay(root)
  if(command==='device'&&args[0]==='share'&&args.length===3)return (await import('./device-relay.mjs')).shareCommand(root,args[1],args[2])
  if(command==='desktop'){
    const {desktopGateway}=await import('./ui.mjs')
    return desktopGateway(root,Number(args[0]))
  }
  if(command==='mobile'||command==='lan'){
    const {uiConfig}=await import('./ui.mjs')
    const {start}=await import(command==='lan'?'../mobile/lan.mjs':'../mobile/start.mjs')
    return start(await uiConfig(root))
  }
  if(command==='serve'){
    const source=sourcePath()
    const ssh=[]
    let port
    while(args.length){
      const flag=args.shift()
      if(flag==='--ssh'&&args.length)ssh.push(args.shift())
      else if(flag==='--ui'&&port===undefined)port=Number(args.length&&!args[0].startsWith('--')?args.shift():4383)
      else throw Error('serve [--ui [port]] [--ssh ALIAS] ...')
    }
    const service=await serve(root,source,false,port,ssh)
    for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>void service.close())
    console.log('Telemono Core ready')
    return
  }
  if(command==='target'){
    const params=args.length===0?{}:args.length===1&&args[0]==='local'?{local:true}:args.length===2?{host:args[0],cwd:args[1]}:null
    if(!params)throw Error('target [local | HANDLE ABSOLUTE_DIRECTORY]')
    console.log(JSON.stringify(await call('target',params),null,2))
    return
  }
  if(command==='workspace'){
    if(args.length===2&&args[0]==='add'&&args[1].trim()){
      console.log(JSON.stringify(await call('workspaces',{path:resolve(args[1])}),null,2))
    }else if(args.length===1&&['list','environments'].includes(args[0])){
      console.log(JSON.stringify(await call(args[0]==='list'?'workspaces':'environments'),null,2))
    }else throw Error('workspace list | add DIRECTORY | environments')
    return
  }
  if(command==='plugin'){
    if(args.length===1&&args[0]==='list')console.log(JSON.stringify(await call('bundles'),null,2))
    else if(args.length===2&&['enable','disable'].includes(args[0])){
      const result=await call('bundle-toggle',{name:args[1],enabled:args[0]==='enable'})
      console.log(JSON.stringify(result))
      if(!['applied','restart-required'].includes(result.application))process.exitCode=1
    }else throw Error('plugin list | enable NAME | disable NAME')
    return
  }
  if(command==='key'){
    if(args.length===1&&args[0]==='status')return console.log(JSON.stringify(await call('key-status')))
    if(args.length!==1||args[0]!=='set'||process.stdin.isTTY)throw Error('key status | key set (pipe one DeepSeek API key via stdin)')
    let value=''
    process.stdin.setEncoding('utf8')
    for await(const chunk of process.stdin){
      value+=chunk
      if(value.length>4098)throw Error('Invalid key input')
    }
    console.log(JSON.stringify(await call('key-set',{value:value.replace(/\r?\n$/,'')})))
    return
  }
  if(command==='run'||command==='chat'){
    const once=command==='run'
    if(once&&!args.join(' ').trim())throw Error('run TEXT')
    const input=once?[args.join(' ')]:createInterface({input:process.stdin,output:process.stdout})
    if(!once&&process.stdin.isTTY)console.error('Telemono · 每行发送一条消息，/exit 退出')
    try{
      for await(const text of input){
        if(!once&&text==='/exit')break
        if(!text.trim())continue
        let {seq}=await call('status')
        const requestId=randomUUID()
        const receipt=await call('prompt',{text,requestId})
        if(!receipt.accepted)throw Error('Core did not accept prompt')
        let matched=false,done=false
        const limit=Date.now()+180000
        while(!done && Date.now()<limit){
          const result=await call('history',{after:seq})
          for(const row of [...result.items,...result.turns].sort((a,b)=>a.seq-b.seq)){
            if(row.requestId===requestId)matched=true
            if(!matched)continue
            if(row.role==='assistant')console.log(row.text)
            if(row.reason){
              done=true
              if(row.reason!=='completed'){
                const message='本轮未完成 ('+row.reason+')。用 status 核对模型，DeepSeek API Key 可用 key status 检查。'
                if(once)throw Error(message)
                console.error(message)
              }
              break
            }
          }
          seq=result.seq
          if(!done&&!result.more)await sleep(250)
        }
        if(!done&&once)throw Error('等待超时，请查看 history，未自动重发。')
        if(!done)console.error('等待超时，请查看 history，未自动重发。')
      }
    }finally{if(!once)input.close()}
    return
  }
  const methods={status:{},history:args.length?{after:Number(args[0])}:{},tasks:{},search:{query:args.join(' ')},
    model:{provider:args[0],model:args[1]},prompt:{text:args.join(' '),requestId:randomUUID()}}
  if(!Object.hasOwn(methods,command))return console.log('telemono device id | device share USER@HOST DIRECTORY | target [local | HANDLE DIRECTORY] | workspace list | workspace add DIRECTORY | workspace environments | plugin list | plugin enable/disable NAME | doctor [--ui] | inspect PATH [host] [device] | serve [--ui [port]] [--ssh ALIAS] | mobile | lan | status | key status | key set | chat | run TEXT | prompt TEXT | history [cursor] | tasks | search TEXT | model PROVIDER MODEL')
  console.log(JSON.stringify(await call(command,methods[command]),null,2))
}
