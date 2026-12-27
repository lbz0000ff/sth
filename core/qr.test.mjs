import {prepare} from './boot.mjs'
import {sourcePath} from './adapter.mjs'
import {spawn,execFileSync} from 'node:child_process'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {randomUUID} from 'node:crypto'
import https from 'node:https'
import http from 'node:http'
import assert from 'node:assert/strict'

const root=await mkdtemp(join(tmpdir(),'telemono-qr-'))
const source=sourcePath()
const bind=async server=>{
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return server.address().port
}
const temp=http.createServer()
const port=await bind(temp)
await new Promise(done=>temp.close(done))
const {home,workspace,profileName}=await prepare(root,source,true,port)
await writeFile(join(root,'openssl.cnf'),'[req]\ndistinguished_name=dn\n[dn]\n')
execFileSync('openssl',['req','-config','openssl.cnf','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes','-keyout','key','-out','cert','-days','1','-sha256','-subj','/CN=core.test','-addext','subjectAltName=DNS:core.test'],{cwd:root,stdio:'ignore',windowsHide:true})
const cert=await readFile(join(root,'cert'))
const proxy=https.createServer({cert,key:await readFile(join(root,'key'))},(req,res)=>{
  if(req.headers.host!==authority){res.writeHead(403);return res.end()}
  const p=http.request({host:'127.0.0.1',port,path:req.url,method:req.method,headers:req.headers,agent:false},up=>{
    res.writeHead(up.statusCode,up.headers)
    up.pipe(res)
  })
  p.on('error',()=>res.destroy())
  req.pipe(p)
})
const external=await bind(proxy)
const authority='core.test:'+external,origin='https://'+authority
const child=spawn(process.execPath,['apps/cli/lib/bin.js','--profile',profileName,'--no-open','--host','127.0.0.1','--port',String(port),'--public-url',origin,'--trusted-host',authority],{cwd:source,windowsHide:true,env:{...process.env,DSH_HOME:home,DSH_PERSONAL_WORKSPACE:workspace,TELEMONO_UI:'1',TELEMONO_FIXTURE:'1',DSH_PERMISSION_MODE:'read-only'},stdio:['pipe','pipe','ignore']})
const exit=once(child,'exit')
const timer=setTimeout(()=>child.kill(),60000)
function call(path,body,cookie){
  return new Promise((ok,no)=>{
    const headers={host:authority,origin,'content-type':path.startsWith('/api/')?'application/json':'text/plain'}
    if(cookie)headers.cookie=cookie
    const req=https.request({host:'127.0.0.1',servername:'core.test',ca:cert,port:external,headers,method:body?'POST':'GET',path,agent:false,timeout:5000},res=>{
      let text=''
      res.on('data',chunk=>text+=chunk).on('end',()=>ok({status:res.statusCode,cookie:res.headers['set-cookie']?.[0],text}))
    })
    req.on('error',no).on('timeout',()=>req.destroy(Error('proxy timeout')))
    req.end(body)
  })
}
try{
  let login,ready
  for await(const line of createInterface({input:child.stdout})){
    if(line.startsWith('dsh web: '))login=URL.parse(line.slice(9))
    if(line.includes('"method":"ready"'))ready=true
    if(login&&ready)break
  }
  assert(login?.origin===origin&&ready)
  const owner=await call('/'+login.search)
  assert.equal(owner.status,303)
  const method='remoteConnection/create'
  const r=await call('/api/'+method,JSON.stringify({type:'client-request',method,rpcId:randomUUID(),payload:{args:{}}}),owner.cookie.split(';')[0])
  assert.equal(r.status,200)
  const ticket=URL.parse(JSON.parse(r.text).result?.value?.url)
  assert(ticket?.origin===origin&&ticket.hash.length===44)
  const redeem=()=>call('/'+ticket.search,ticket.hash.slice(1))
  const first=await redeem()
  assert.equal(first.status,204)
  assert(first.cookie.includes('Secure')&&first.cookie.includes('HttpOnly'))
  assert.equal((await redeem()).status,410)
  console.log('PASS native QR exchange behind isolated HTTPS proxy, Secure cookie and replay rejection')
}finally{
  clearTimeout(timer)
  child.stdin.end()
  const stop=setTimeout(()=>child.kill(),4000)
  await exit
  clearTimeout(stop)
  proxy.close()
}
