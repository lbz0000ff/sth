import {randomInt} from 'node:crypto'
import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
export const origin='http://127.0.0.1:14381'
export function piTunnel(session, fixture,target='lbzpi@lbzpi'){
  if(!/^[a-zA-Z0-9_][\w.-]*@[a-zA-Z0-9][\w.-]*$/.test(target))throw Error('SSH host')
  if(fixture&&!/^\/tmp\/telemono-check-[a-zA-Z0-9]+$/.test(fixture))throw Error('Invalid fixture')
  let child,secret,closed=false,latency
  const ssh=process.platform==='win32'?join(process.env.SystemRoot,'System32/OpenSSH/ssh.exe'):'ssh'
  session.webRequest.onBeforeSendHeaders({urls:[origin+'/*','ws://127.0.0.1:14381/*']},(details,done)=>{
    if(!secret||!['http:','ws:'].includes(new URL(details.url).protocol)||new URL(details.url).host!=='127.0.0.1:14381')return done({cancel:true})
    done({requestHeaders:{...details.requestHeaders,'Tailscale-User-Login':secret}})
  })
  function stop(){
    secret=undefined
    child?.stdin.end()
    child?.kill()
    child=null
  }
  async function connect(){
    const port=randomInt(20000,60000)
    const command=fixture?
      'cd '+fixture+' && TELEMONO_HOME="$(cat test-root)" ~/pa/.runtime/node/bin/node core/index.mjs desktop '+port:
      '~/.local/bin/telemono desktop '+port
    const proc=child=spawn(ssh,['-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes',
      '-o','ExitOnForwardFailure=yes','-o','ConnectTimeout=6','-o','ServerAliveInterval=5',
      '-o','ServerAliveCountMax=2','-L','127.0.0.1:14381:127.0.0.1:'+port,target,command],
      {windowsHide:true,stdio:['pipe','pipe','ignore']})
    proc.stdin.on('error',()=>{})
    proc.on('error',()=>{if(child===proc)stop()})
    proc.once('exit',()=>{if(child===proc){secret=undefined;child=null}})
    const lines=createInterface({input:proc.stdout})
    const timer=setTimeout(()=>proc.kill(),11000)
    try{
      const key=await Promise.race([once(lines,'line').then(([v])=>v),once(proc,'close').then(()=>null)])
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
