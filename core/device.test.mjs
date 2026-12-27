import {fork} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {mkdtemp,readFile,writeFile,mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {deviceProvider} from './device.mjs'

if(process.send){
  const [root,peer]=process.argv.slice(2)
  const device=await deviceProvider(root)
  const folder=join(root,'allowed')
  await device.allow(peer,folder)
  process.send(device.id)
  process.on('message',async m=>{
    try{
      const r=await device.receive(peer,m)
      // Local policy in this fixture revokes immediately after one listing.
      await device.revoke(peer)
      process.send(r)
    }catch{process.send(null)}
  })
}else{
  const root=await mkdtemp(join(tmpdir(),'telemono-devices-'))
  const a=join(root,'core'),b=join(root,'desktop')
  const caller=await deviceProvider(a)
  await mkdir(join(b,'allowed'),{recursive:true})
  await writeFile(join(b,'allowed','example.txt'),'not transmitted')
  await writeFile(join(b,'outside.txt'),'private')
  const child=fork(new URL(import.meta.url),[b,caller.id],{windowsHide:true})
  try{
    const [peer]=await once(child,'message')
    async function send(message){
      child.send(message)
      return (await once(child,'message'))[0]
    }
    await assert.rejects(caller.list(peer,m=>send({...m,path:'..'})))
    const result=await caller.list(peer,send)
    assert.deepEqual(result.names,['example.txt'])
    await assert.rejects(caller.list(peer,send))
    const reopened=await deviceProvider(b)
    assert.equal(reopened.id,peer)
    await assert.rejects(caller.list(peer,m=>reopened.receive(caller.id,m)))
    for(const home of [a,b]){
      const log=await readFile(join(home,'device','audit.jsonl'),'utf8')
      assert(log.includes(result.requestId)&&!log.includes('example.txt')&&!log.includes(root))
    }
    console.log('PASS two processes, fixed directory, revoked access, stable identity, correlated private audit')
  }finally{child.disconnect()}
}
