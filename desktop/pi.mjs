import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
export const origin='http://127.0.0.1:14381'
export function piTunnel(session, target='lbzpi@lbzpi'){
  if(!/^[a-zA-Z0-9_][\w.-]*@[a-zA-Z0-9][\w.-]*$/.test(target))throw Error('SSH host')
  let child,secret,closed=false,latency
  const ssh=process.platform==='win32'?join(process.env.SystemRoot,'System32/OpenSSH/ssh.exe'):'ssh'
  session.webRequest.onBeforeSendHeaders({urls:[origin+'/*','ws://127.0.0.1:14381/*']},(details,done)=>{
    if(!secret)return done({cancel:true})
    done({requestHeaders:{...details.requestHeaders,'Tailscale-User-Login':secret}})
  })
  function stop(){
    secret=undefined
    child?.stdin.end()
    child?.kill()
    child=null
  }
  async function connect(){
    const proc=child=spawn(ssh,['-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes',
      '-o','ExitOnForwardFailure=yes','-o','ConnectTimeout=6','-o','ServerAliveInterval=5',
      '-o','ServerAliveCountMax=2','-L','127.0.0.1:14381:127.0.0.1:14382',target,'~/.local/bin/project8443 desktop'],
      {windowsHide:true,stdio:['pipe','pipe','ignore']})
    proc.stdin.on('error',()=>{})
    proc.once('exit',()=>{if(child===proc){secret=undefined;child=null}})
    const lines=createInterface({input:proc.stdout})
    const timer=setTimeout(()=>proc.kill(),11000)
    try{
      const key=await Promise.race([once(lines,'line').then(([v])=>v),once(proc,'exit').then(()=>null)])
      if(closed||child!==proc||!key||!/^[a-f0-9]{64}$/.test(key))throw Error('SSH unavailable')
      secret=key
    }finally{clearTimeout(timer);lines.close()}
  }
  async function poll(){
    if(closed)throw Error()
    try{
      if(!secret)await connect()
      const start=performance.now()
      const response=await fetch(origin+'/ls/status',{headers:{'Tailscale-User-Login':secret},redirect:'error',signal:AbortSignal.timeout(4000)})
      if(!response.ok||(await response.json()).id!=='desktop')throw Error()
      latency=Math.round(performance.now()-start)
      return {url:origin+'/',pid:'pi',latency}
    }catch(e){stop();throw e}
  }
  return {poll,close(){closed=true;stop()}}
}
