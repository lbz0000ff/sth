import {open,stat} from 'node:fs/promises'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {loadDeployment,deploymentEnv} from '../personal-agent-config.mjs'

const config=await loadDeployment()
const {web,dshHome,dshSource,workspace,cliArgs}=config
if(web.host!=='127.0.0.1'||web.publicUrl||web.port===4382)throw Error('需要独立的本地回环端口')
for(const path of [workspace,join(dshHome,'profiles/web')]){
  if(!(await stat(path)).isDirectory())throw Error('未配置主机工作区或 Web profile')
}
if(process.argv.includes('--check')){
  console.log('Host configuration OK',process.platform,process.arch,process.version)
}else{
  if(process.platform!=='linux')throw Error('仅供 Linux systemd 主机使用')
  // Fail before touching the private launch log if another service owns the port.
  const probe=createServer().listen(web.port,web.host)
  await once(probe,'listening')
  await new Promise(resolve=>probe.close(resolve))
  process.umask(0o077)
  const log=await open(join(dshHome,'web.stdout.log'),'w',0o600)
  await log.chmod(0o600)
  const child=spawn(process.execPath,[...cliArgs,'web','--host',web.host,'--port',String(web.port),'--no-open'],
    {cwd:dshSource,env:deploymentEnv(config),stdio:['ignore',log.fd,'ignore']})
  await log.close()
  const [code]=await once(child,'exit')
  process.exitCode=code??1
}
