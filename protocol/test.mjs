import {serve,request} from '../core/local.mjs'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {coreLink} from '../desktop/core-link.mjs'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {setTimeout as sleep} from 'node:timers/promises'

const home=await mkdtemp(join(tmpdir(),'p8443-protocol-'))
const service=await serve(home,resolve(process.env.TELEMONO_DSH||'deepseek-harness'),true)
let child,link,online=0,offline=0
const pages=[],items=[],identities=[]
async function until(check){
  for(let i=0;i<400;i++){
    if(check())return
    await sleep(50)
  }
  throw Error('Timed out at '+JSON.stringify({online,offline,pages:pages.length,items:items.length}))
}
try{
  const legacy=spawn(process.execPath,[resolve('protocol/bridge.mjs')],{
    env:{...process.env,TELEMONO_HOME:home},windowsHide:true
  })
  try{
    const lines=createInterface({input:legacy.stdout})
    const hello=once(lines,'line',{signal:AbortSignal.timeout(10000)})
    legacy.stdin.write(JSON.stringify({jsonrpc:'2.0',id:1,method:'hello',params:{version:1}})+'\n')
    const [line]=await hello
    assert.equal(JSON.parse(line).result.backend,'project8443-core')
    console.log('PASS legacy hello to Telemono bridge')
  }finally{legacy.stdin.end()}
  link=coreLink((type,data)=>{
    if(type==='identity')identities.push(data)
    if(type==='online')online++
    if(type==='offline')offline++
    if(type==='page'){pages.push(data);items.push(...data.items)}
  },{home,node:process.execPath,bridge:resolve('protocol/bridge.mjs'),onSpawn:p=>child=p})
  await until(()=>online)
  assert.throws(()=>link.call('model'))
  assert.deepEqual((await link.call('tasks')).tasks,[])
  const first={text:'再聊别的',requestId:randomUUID()}
  assert.ok((await link.call('prompt',first)).accepted)
  await until(()=>items.length>=2)
  assert.equal(items[0].requestId,first.requestId)
  child.kill()
  await until(()=>offline)
  assert.throws(()=>link.call('prompt',first))
  await request(home,'prompt',{text:'紧接着问',requestId:randomUUID()})
  await until(()=>online>=2&&items.length>=4)
  const {coreId}=await request(home,'status')
  assert.ok(coreId)
  assert.deepEqual(identities,[coreId,coreId])
  await assert.rejects(request(home,'prompt',{text:'wrong host'},randomUUID()))
  assert.equal((await request(home,'history')).items.length,4)
  assert.equal(pages.filter(p=>p.reset).length,1)
  assert.equal(new Set(items.map(x=>x.seq)).size,4)
  assert.deepEqual(items.map(x=>x.role),['user','assistant','user','assistant'])
  assert.match(items[3].text,/收到后续消息/)
  await link.call('prompt',first)
  assert.equal((await link.call('history',{after:0})).items.length,4)
  assert.equal((await link.call('search',{query:'换个话题'})).items.length,1)
  console.log('PASS protocol v1, reconnect, offline catch-up, dedup, search, tasks, method restrictions')
}finally{link?.close();await service.close()}
