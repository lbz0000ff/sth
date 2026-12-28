import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {deviceProvider} from './device.mjs'

function channel(input,output){
  const reader=createInterface({input})
  const lines=reader[Symbol.asyncIterator]()
  return {
    close:()=>reader.close(),
    send:value=>output.write(JSON.stringify(value)+'\n'),
    async read(){
      const {value,done}=await lines.next()
      if(done||value.length>200000)throw Error('Device channel closed')
      return JSON.parse(value)
    }
  }
}

// Only run at the authenticated end of the owner's SSH command.
export async function relay(root){
  if(process.stdin.isTTY||process.stdout.isTTY)throw Error('SSH stdio required')
  const {request}=await import('./local.mjs')
  const {coreId}=await request(root,'status')
  const io=channel(process.stdin,process.stdout)
  let peer,lease
  const control=(action,result)=>request(root,'device-control',{peer,lease,action,result},coreId)
  const revoke=()=>{if(lease)void control('revoke').catch(()=>{})}
  process.stdin.once('end',revoke)
  try{
    io.send({coreId})
    peer=(await io.read()).peer
    lease=await control('offer')
    if(process.stdin.readableEnded)throw Error()
    const next=control('poll')
    io.send({ready:true})
    const message=await next
    if(!message)throw Error('Expired')
    io.send(message)
    await control('finish',await io.read())
    lease=null
    io.send({done:true})
  }finally{
    process.stdin.off('end',revoke)
    revoke()
    io.close()
  }
}

export async function share(root,directory,child,ready,signal,expectedCore){
  const io=channel(child.stdout,child.stdin)
  const cancel=()=>{child.stdin.end();io.close()}
  signal?.addEventListener('abort',cancel,{once:true})
  const timeout=setTimeout(()=>{cancel();child.kill()},35000)
  child.stdin.on('error',()=>{})
  child.on('error',()=>io.close())
  let device,peer
  try{
    signal?.throwIfAborted()
    device=await deviceProvider(root)
    const {coreId}=await io.read()
    if(expectedCore!==undefined&&coreId!==expectedCore)throw Error('Core identity changed')
    await device.allow(coreId,directory,20000)
    peer=coreId
    io.send({peer:device.id})
    if(!(await io.read()).ready)throw Error()
    ready(device.id)
    const message=await io.read()
    const result=await device.receive(peer,message)
    signal?.throwIfAborted()
    io.send(result)
    if(!(await io.read()).done)throw Error()
    return result.requestId
  }finally{
    signal?.removeEventListener('abort',cancel)
    clearTimeout(timeout)
    io.close()
    child.stdin.end()
    if(peer)await device.revoke(peer)
    if(child.exitCode===null&&child.signalCode===null){
      await new Promise(resolve=>{
        const timer=setTimeout(()=>{child.kill();resolve()},1500)
        child.once('close',()=>{clearTimeout(timer);resolve()})
      })
    }
  }
}

export async function shareCommand(root,target,directory){
  if(!/^[a-zA-Z0-9_][\w.-]*@[a-zA-Z0-9][\w.-]*$/.test(target)||!directory)throw Error('device share USER@HOST DIRECTORY')
  const child=spawn('ssh',['-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ForwardAgent=no',
    '-o','ForwardX11=no','-o','ClearAllForwardings=yes','-o','ConnectTimeout=7',target,'~/.local/bin/telemono device relay'],
    {windowsHide:true,stdio:['pipe','pipe','ignore']})
  const controller=new AbortController()
  const cancel=()=>controller.abort()
  process.once('SIGINT',cancel)
  try{
    const receipt=await share(root,directory,child,id=>console.log('已授权一次目录列表，最长 20 秒，Ctrl+C 撤销。设备',id),controller.signal)
    console.log('目录列表已传送，授权已结束。回执',receipt)
  }catch{throw Error('未确认传送。授权已结束，请检查主机连接或重新授权。')}
  finally{process.off('SIGINT',cancel)}
}
