#!/usr/bin/env node
import {execFileSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {join} from 'node:path'
import {homedir} from 'node:os'
import {loadDeployment} from '../personal-agent-config.mjs'

const command=process.argv[2]||'help'
const unit='liusheng-host.service'
process.env.PERSONAL_AGENT_CONFIG??=join(homedir(),'pa','.personal-agent.local.json')
function system(...args){
  return execFileSync('systemctl',['--user',...args,unit],{encoding:'utf8'}).trim()
}
async function main(){
  if(command==='core')return (await import('./local.mjs')).cli(process.argv.slice(3))
  if(['start','stop','restart'].includes(command))system(command)
  if(['status','start','stop','restart'].includes(command)){
    console.log('Telemono legacy Web Host',process.platform,process.arch,process.version)
    console.log(system('show','-p','ActiveState,SubState,MemoryCurrent,NRestarts,UnitFileState'))
  }else if(command==='mobile'){
    await (await import('../mobile/start.mjs')).start(await loadDeployment())
  }else if(command==='desktop' && !process.stdin.isTTY && !process.stdout.isTTY){
    if(system('is-active')!=='active')throw Error()
    const secret=randomBytes(32).toString('hex')
    const {gateway}=await import('../mobile/gateway.mjs')
    const {server}=gateway(await loadDeployment(),'http://127.0.0.1:14381',secret,{desktop:true})
    server.listen(14382,'127.0.0.1')
    await once(server,'listening')
    process.stdin.on('end',()=>process.exit(0))
    process.stdin.resume()
    process.stdout.write(secret+'\n')
  }else console.log('project8443 core help | status | start | stop | restart | mobile')
}
main().catch(()=>{console.error('project8443: command failed; check service and port availability');process.exitCode=1})
