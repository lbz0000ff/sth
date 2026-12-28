import {randomInt} from 'node:crypto'
import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {coreIdentity} from '../protocol/client.mjs'
import {routes} from './routes.mjs'
export const origin='http://127.0.0.1:14381'
export function piTunnel(session, fixture,onDisconnect=()=>{},onReady=()=>{},target='lbzpi@lbzpi'){
  if(!/^[a-zA-Z0-9_][\w.-]*@[a-zA-Z0-9][\w.-]*$/.test(target))throw Error('SSH host')
  if(fixture&&!/^\/tmp\/telemono-check-[a-zA-Z0-9]+$/.test(fixture))throw Error('Invalid fixture')
  const paths=routes(undefined,target)
  let child,secret,verified=false,coreId,closed=false,latency,route,pending,retry
  const ssh=process.platform==='win32'?join(process.env.SystemRoot,'System32/OpenSSH/ssh.exe'):'ssh'
  session.webRequest.onBeforeSendHeaders({urls:[origin+'/*','ws://127.0.0.1:14381/*']},(details,done)=>{
    if(!verified||!secret||!['http:','ws:'].includes(new URL(details.url).protocol)||new URL(details.url).host!=='127.0.0.1:14381')return done({cancel:true})
    done({requestHeaders:{...details.requestHeaders,'Tailscale-User-Login':secret}})
  })
  function stop(){
    verified=false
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
    route=paths.next()
    const proc=child=spawn(ssh,[...route.args,'-o','ExitOnForwardFailure=yes',
      '-L','127.0.0.1:14381:127.0.0.1:'+port,target,command],
      {windowsHide:true,stdio:['pipe','pipe','ignore']})
    proc.stdin.on('error',()=>{})
    proc.on('error',()=>{if(child===proc)stop()})
    proc.once('exit',()=>{
      if(child!==proc)return
      const live=!!secret
      secret=undefined
      child=null
      if(live&&!closed){
        onDisconnect()
        // Recover the transport immediately, without navigating or replaying writes.
        clearTimeout(retry)
        retry=setTimeout(()=>{if(!closed&&!secret)void poll().catch(()=>{})},150)
      }
    })
    const lines=createInterface({input:proc.stdout})
    const timer=setTimeout(()=>proc.kill(),11000)
    try{
      const key=await Promise.race([once(lines,'line').then(([v])=>v),once(proc,'close').then(()=>null)])
      if(closed||child!==proc||!key||!/^[a-f0-9]{64}$/.test(key))throw Error('SSH unavailable')
      verified=false
      secret=key
    }finally{clearTimeout(timer);lines.close()}
  }
  async function probe(){
    if(closed)throw Error()
    try{
      const opening=!secret
      if(opening)await connect()
      const start=performance.now()
      const response=await fetch(origin+'/ls/status',{headers:{'Tailscale-User-Login':secret},redirect:'error',signal:AbortSignal.timeout(4000)})
      if(!response.ok||!secret||closed)throw Error()
      const status=await response.json()
      const identity=coreIdentity(status.coreId)
      if(status.id!=='desktop'||(coreId!==undefined&&identity!==coreId))throw Error()
      coreId=identity
      verified=true
      latency=Math.round(performance.now()-start)
      paths.connected()
      if(opening&&secret&&!closed)onReady(route.name,latency,coreId)
      return {url:origin+'/',pid:'pi',latency,route:route.name}
    }catch(e){stop();throw e}
  }
  function poll(){
    return pending??=probe().finally(()=>{pending=undefined})
  }
  return {
    poll,close(){closed=true;clearTimeout(retry);stop()},
    ...(fixture?{interruptTestTransport(){child.kill()}}:{})
  }
}
