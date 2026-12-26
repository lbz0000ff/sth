import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { open, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { deploymentEnv } from '../personal-agent-config.mjs'

export function localUrl(log, origin) {
  const raw = [...log.matchAll(/^dsh web: (https?:\/\/\S+)/gm)].at(-1)?.[1]
  if (!raw) return
  const url = new URL(raw)
  if (url.origin !== origin || url.username || url.password) throw Error('地址不匹配')
  return url.href
}

async function listener(port) {
  const {stdout} = await promisify(execFile)(join(process.env.SystemRoot,'System32/netstat.exe'),
    ['-ano','-p','tcp'], {windowsHide:true, timeout:4000, maxBuffer: 8*1024*1024})
  const rows = stdout.split(/\r?\n/).map(line=>line.trim().split(/\s+/))
    .filter(([,addr,,state])=>state==='LISTENING' && addr?.endsWith(':'+port))
  if (!rows.length) return 0
  if (rows.length!==1 || rows[0][1]!=='127.0.0.1:'+port) throw Error('端口冲突')
  return Number(rows[0][4])
}

export function monitor(config, node, inspect=listener) {
  const {web:{host,port,publicUrl},dshHome,dshSource,cliArgs}=config
  if (host!=='127.0.0.1' || publicUrl) throw Error('仅支持本地部署')
  const origin='http://127.0.0.1:'+port
  const record=join(dshHome,'web-'+port+'.pid')
  const log=join(dshHome,'web.stdout.log')
  let retry=0, failures=0, cached, checked=0
  return async function poll(force=false) {
    // A cached PID is only a heartbeat. Always verify ownership before navigation.
    if (!force && cached && performance.now()-checked<60000) {
      try { process.kill(cached.pid,0); return cached }
      catch(e) { if(e.code!=='ESRCH') throw e }
    }
    cached=undefined
    const [pid,raw]=await Promise.all([inspect(port),readFile(record,'utf8').catch(e=>{
      if(e.code!=='ENOENT') throw e
      return '0'
    })])
    const known=Number(raw)
    if(!Number.isSafeInteger(known) || known<0) throw Error('无效的服务记录')
    if (pid) {
      if (pid!==known) throw Error('服务归属不明')
      const url=localUrl(await readFile(log,'utf8'),origin)
      if (url) {
        failures=0
        checked=performance.now()
        cached={pid,url}
        return cached
      }
      return
    }
    if (known) {
      try { process.kill(known,0); return } catch(e) { if(e.code!=='ESRCH') throw e }
    }
    if (Date.now()<retry) return
    retry=Date.now()+Math.min(120000,5000*2**failures++)
    const fd=await open(log,'w')
    try {
      const child=spawn(node,[...cliArgs,'web','--host',host,'--port',String(port),'--no-open'],
        {cwd:dshSource,env:deploymentEnv(config),windowsHide:true,detached:true,stdio:['ignore',fd.fd,'ignore']})
      await new Promise((resolve,reject)=>child.once('spawn',resolve).once('error',reject))
      child.unref()
      await writeFile(record,String(child.pid))
    } finally { await fd.close() }
  }
}
