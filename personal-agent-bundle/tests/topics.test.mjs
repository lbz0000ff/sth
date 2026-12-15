import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadDeployment } from '../../personal-agent-config.mjs'

// Match the real host's module-resolution anchor without starting the web app.
const launcher=process.argv[1]
process.argv[1]=join((await loadDeployment()).dshSource,'apps/cli/src/bin.ts')
const { selectTopics, registerTopics, createCatalog }=await import('../topics.mjs')
process.argv[1]=launcher
const topic=(id,...aliases)=>({id,aliases,decision:'保留原始记录',version:1,source:'fixture'})
const topics=[topic('storage','存储方案','共享短语'),topic('board','树莓派','共享短语'),topic('drive','SSD'),topic('power','电源方案')]
const ids=(query,receipts={})=>selectTopics(topics,query,receipts).map(message=>message.source.topicId)

test('explicit aliases, ambiguity, normalization, stable order and budget',()=>{
  assert.deepEqual(ids('普通聊天'),[])
  assert.deepEqual(ids('共享短语'),[])
  assert.deepEqual(ids('共享短语，以及存储方案'),['storage'])
  assert.deepEqual(ids('树莓派的存储方案和ＳｓＤ，顺便电源方案'),['board','storage','drive'])
  assert.deepEqual(ids('存储方案和存储方案'),['storage'])
  assert.deepEqual(selectTopics([topic('a','树莓派'),topic('b','树莓派供电')],'树莓派供电',{}).map(m=>m.source.topicId),['b'])
})
test('overlaps respect subsequent mention order and Latin word boundaries',()=>{
  const list = [topic('a','树莓派'),topic('b','树莓派供电'),topic('c','移动电源')]
  const result = selectTopics(list,'树莓派供电、移动电源和树莓派',{})
  assert.deepEqual(result.map(m=>m.source.topicId),['b','c','a'])
  assert.deepEqual(ids('SSDT、fooSSD、ssd_2'),[])
  assert.deepEqual(ids('用SSD吧'),['drive'])
})
test('snapshot content remains data and receipts deduplicate per topic',()=>{
  const [a,b]=selectTopics(topics,'存储方案和树莓派',{})
  assert.deepEqual(ids('存储方案和树莓派',{storage:a.source.digest}),['board'])
  const changed={...topics[1],version:2,decision:'<test>'}
  const result=selectTopics([changed],'树莓派',{board:b.source.digest})
  assert.equal(result.length,1)
  assert(!result[0].content[0].text.includes('<test>'))
})
test('concurrent edits conflict, removal is durable and invalid files survive',async()=>{
  const path=join(await mkdtemp(join(tmpdir(),'pa-topic-')),'topics.json')
  const run=createCatalog(path)
  const initial=await run({action:'topics'})
  const [a,b]=await Promise.all(topics.slice(0,2).map(topic=>run({action:'save',topic,revision:initial.revision})))
  assert.equal(b.error,'conflict')
  const saved=await run({action:'save',topic:{...a.topics[0],decision:'新版本'},revision:a.revision})
  assert.equal(saved.topics[0].version,2)
  assert.equal((await run({action:'remove',id:'storage',revision:a.revision})).error,'conflict')
  assert.deepEqual((await run({action:'remove',id:'storage',revision:saved.revision})).topics,[])
  await writeFile(path,'broken')
  await assert.rejects(run({action:'save',topic:topics[0],revision:initial.revision}))
  assert.equal(await readFile(path,'utf8'),'broken')
})
test('only user queries recall, compaction permits re-entry and corrupt data fails soft',async()=>{
  const path=join(await mkdtemp(join(tmpdir(),'pa-recall-')),'topics.json')
  await writeFile(path,JSON.stringify({topics}))
  let def,state={},warnings=0
  const recall=await registerTopics({sessionProjections:{register:d=>{def=d;return {stateOf:()=>state}}},logger:()=>({warn:()=>warnings++})},path)
  const query=kind=>recall({},[{content:[{type:'text',text:'存储方案'}],source:{kind}}],new AbortController().signal)
  assert.deepEqual(await query('personal-task'),[])
  const [first]=await query('user')
  state=def.apply(state,{type:'user/message',data:first})
  assert.deepEqual(await query('user'),[])
  state=def.apply(state,{type:'compaction/end'})
  assert.deepEqual(await query('user'),[first])
  await writeFile(path,'x'.repeat(65537))
  assert.deepEqual(await query('user'),[])
  assert.deepEqual(await query('user'),[])
  assert.equal(warnings,1)
})
