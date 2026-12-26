import {gateway} from './gateway.mjs'
import {execFileSync} from 'node:child_process'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {once} from 'node:events'
import https from 'node:https'
import {createServer} from 'node:net'
import assert from 'node:assert/strict'
import test from 'node:test'

test('LAN client rejects untrusted server and requires pairing',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'telemono-tls-'))
  await writeFile(join(dir,'openssl.cnf'),'[req]\ndistinguished_name=dn\n[dn]\n')
  execFileSync('openssl',['req','-config','openssl.cnf','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:prime256v1','-nodes',
    '-keyout','key','-out','cert','-days','1','-sha256','-subj','/CN=Telemono',
    '-addext','subjectAltName=IP:127.0.0.1','-addext','basicConstraints=critical,CA:FALSE',
    '-addext','extendedKeyUsage=serverAuth'],{cwd:dir,stdio:'pipe',windowsHide:true})
  const cert=await readFile(join(dir,'cert')),key=await readFile(join(dir,'key'))
  const temp=createServer().listen(0,'127.0.0.1')
  await once(temp,'listening')
  const port=temp.address().port
  await new Promise(ok=>temp.close(ok))
  const origin='https://127.0.0.1:'+port
  const {server,issue,revoke,list}=gateway({web:{host:'127.0.0.1',port:4383}},origin,'lan',{tls:{key,cert}})
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  function call(path,headers={},body,trust=true){
    return new Promise((ok,no)=>{
      const r=https.request(origin+path,{method:body?'POST':'GET',headers,agent:false,ca:trust?cert:undefined},res=>{
        res.resume()
        ok(res)
      })
      r.on('error',no)
      r.end(body)
    })
  }
  try{
    await assert.rejects(call('/',{},undefined,false),{code:'DEPTH_ZERO_SELF_SIGNED_CERT'})
    assert.equal((await call('/')).statusCode,200)
    assert.equal((await call('/ls/status',{'tailscale-user-login':'lan'})).statusCode,401)
    const body='code='+issue()
    assert.equal((await call('/ls/pair',{origin:'https://example.org'},body)).statusCode,403)
    const paired=await call('/ls/pair',{origin},body)
    assert.equal(paired.statusCode,303)
    const cookie=paired.headers['set-cookie'][0].split(';')[0]
    assert.equal((await call('/ls/status',{cookie})).statusCode,200)
    assert.equal((await call('/ls/pair',{origin},body)).statusCode,403)
    assert(revoke(list()[0].id))
    assert.equal((await call('/ls/status',{cookie})).statusCode,401)
  }finally{server.closeAllConnections();server.close()}
})
import {lanAddress} from './lan.mjs'

test('LAN follows DHCP without exposing a second interface',()=>{
  const nic=address=>[{address,family:'IPv4',internal:false}]
  const network={wlan0:nic('192.168.1.12'),tailscale0:nic('100.64.0.1'),docker0:nic('172.17.0.1')}
  assert.equal(lanAddress(network),'192.168.1.12')
  network.wlan0=nic('10.1.2.3')
  assert.equal(lanAddress(network),'10.1.2.3')
  network.eth0=nic('172.16.0.3')
  assert.throws(()=>lanAddress(network))
  assert.equal(lanAddress(network,'wlan0'),'10.1.2.3')
  assert.throws(()=>lanAddress(network,'missing'))
  assert.throws(()=>lanAddress({eth0:nic('203.0.113.3')}))
})
