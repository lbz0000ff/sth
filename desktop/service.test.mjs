import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {monitor,localUrl} from './service.mjs'

test('refuses foreign listeners and nonlocal URLs',async()=>{
  const dshHome=await mkdtemp(join(tmpdir(),'ls-conflict-'))
  const web={host:'127.0.0.1',port:12346}
  const poll=monitor({dshHome,web},process.execPath,async()=>123)
  await assert.rejects(poll(),/归属/)
  assert.throws(()=>monitor({web:{...web,publicUrl:'https://example.org'}}),/本地/)
  assert.throws(()=>localUrl('dsh web: http://localhost:12346/','http://127.0.0.1:12346'),/地址/)
})

test('starts once, reattaches, recovers a crashed local child', {timeout:25000},async()=>{
  const dshHome=await mkdtemp(join(tmpdir(),'ls-restart-'))
  const script=join(dshHome,'stub.cjs')
  await writeFile(script,`const server=require('net').createServer()
server.listen(Number(process.argv.at(-2)),'127.0.0.1',()=>console.log('dsh web: http://127.0.0.1:'+server.address().port+'/'))
setTimeout(()=>process.exit(),15000)`)
  const {createServer}=await import('node:net')
  const socket=createServer()
  await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve))
  const web={host:'127.0.0.1',port:socket.address().port}
  await new Promise(resolve=>socket.close(resolve))
  const config={dshHome,dshSource:dshHome,workspace:dshHome,cliArgs:[script],web}
  const poll=monitor(config,process.execPath)
  const ready=async()=>{
    for(let i=0;i<45;i++){
      const service=await poll()
      if(service)return service
      await delay(200)
    }
    assert.fail('listener did not start')
  }
  const first=await ready()
  assert.deepEqual(await monitor(config,process.execPath)(),first)
  process.kill(first.pid)
  await delay(400)
  const second=await ready()
  assert.notEqual(first.pid,second.pid)
  process.kill(second.pid)
})

test('steady heartbeat avoids repeated process scans, forced checks reject changed ownership',async()=>{
  const dshHome=await mkdtemp(join(tmpdir(),'ls-cache-'))
  const web={host:'127.0.0.1',port:12347}
  await writeFile(join(dshHome,'web-12347.pid'),String(process.pid))
  await writeFile(join(dshHome,'web.stdout.log'),'dsh web: http://127.0.0.1:12347/')
  let calls=0
  const poll=monitor({web,dshHome},process.execPath,async()=>++calls===1?process.pid:process.pid+1)
  const first=await poll()
  for(let i=0;i<11;i++)assert.deepEqual(await poll(),first)
  assert.equal(calls,1)
  await assert.rejects(poll(true),/归属/)
})
