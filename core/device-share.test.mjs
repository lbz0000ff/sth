import {randomUUID} from 'node:crypto'
import {spawn} from 'node:child_process'
import {mkdtemp,mkdir,writeFile,readFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
import {serve,request} from './local.mjs'
import {sourcePath} from './adapter.mjs'
import {share} from './device-relay.mjs'

const root=await mkdtemp(join(tmpdir(),'telemono-share-'))
const core=join(root,'core'),desktop=join(root,'desktop'),dir=join(desktop,'shared')
await mkdir(dir,{recursive:true})
await writeFile(join(dir,'visible-fixture.txt'),'PRIVATE_CONTENT')
await writeFile(join(desktop,'outside.txt'),'OUTSIDE')
const host=await serve(core,sourcePath(),true)
const relay=()=>spawn(process.execPath,[resolve('core/index.mjs'),'device','relay'],{
  env:{...process.env,TELEMONO_HOME:core},windowsHide:true,stdio:['pipe','pipe','ignore']})
async function ask(){
  const {seq}=await request(core,'status')
  await request(core,'prompt',{text:'CHECK_SHARED_FOLDER'})
  for(let i=0;i<120;i++){
    await wait(100)
    const page=await request(core,'history',{after:seq})
    const message=page.items.findLast(r=>r.role==='assistant')
    if(page.turns.length&&message)return message.text
  }
  throw Error('Missing device reply')
}
try{
  await assert.rejects(share(desktop,dir,relay(),()=>assert.fail('wrong Core accepted'),undefined,randomUUID()),/Core identity changed/)
  await assert.rejects(readFile(join(desktop,'device/audit.jsonl')),{code:'ENOENT'})
  const ready=Promise.withResolvers()
  const sent=share(desktop,dir,relay(),ready.resolve)
  sent.catch(ready.reject)
  await ready.promise
  const [receipt,text]=await Promise.all([sent,ask()])
  assert.equal(text,'SHARED_OK')
  assert.equal(await ask(),'SHARED_DENIED')
  for(const [home,event] of [[desktop,'completed'],[core,'received']]){
    const log=await readFile(join(home,'device/audit.jsonl'),'utf8')
    assert(!log.includes(root)&&!log.includes('visible-fixture')&&!log.includes('PRIVATE_CONTENT'))
    assert(log.trim().split('\n').map(JSON.parse).some(r=>r.requestId===receipt&&r.event===event))
  }
  const cancel=new AbortController()
  await assert.rejects(share(desktop,dir,relay(),()=>cancel.abort(),cancel.signal))
  assert.equal(await ask(),'SHARED_DENIED')
  const events=(await readFile(join(desktop,'device/audit.jsonl'),'utf8')).trim().split('\n').map(JSON.parse)
  assert.deepEqual(events.slice(-2).map(e=>e.event),['grant','revoke'])
  assert.equal(events.filter(e=>e.event==='completed').length,1)
  console.log('PASS main agent one-shot directory, second call denied, correlated audit')
}finally{await host.close()}
