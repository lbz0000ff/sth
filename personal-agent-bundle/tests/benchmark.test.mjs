import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { testTopics } from './topic-roundtrip.mjs'

// Verify orchestration offline. Synthetic counters are intentionally omitted
// from provider comparisons and never enter the installed profile.
test('AB/BA isolates topic names, accounts for workers separately and cleans only owned notes',async t=>{
  const home=pathToFileURL(await mkdtemp(join(tmpdir(),'pa-benchmark-'))+sep)
  const tasks=new Map()
  const answers=new Map()
  const recalled=new Set()
  let topics=[],revision=0
  const rpc=async(method,{request})=>{
    if(method==='session/events') return {records:[{type:'event',event:{type:'assistant/message',data:{usage:{inputTokens:42}}}}]}
    assert.equal(method,'personal/act')
    if (request.action!=='topics') {
      assert.equal(request.revision,revision)
      revision++
      if (request.action==='save') topics.push(request.topic)
      else topics=topics.filter(item=>item.id!==request.id)
    }
    return {topics:topics.slice(),revision}
  }
  const settled=async input=>{
    const events=[]
    const name=input.match(/orchid-[a-z0-9]+/)?.[0]
    let text
    if (input.startsWith('We are')) {
      answers.set(name,input.match(/A_PRIOR_\w+/)[0])
      text='A_ACK'
    } else if (input.startsWith('Call personal_task')) {
      const args=JSON.parse(input.match(/\{.*\}/)[0])
      tasks.set(args.request_key,{state:'completed',result:args.task.split(' ')[2].slice(0,-1)})
      text='B_ACCEPTED'
    } else if (input.startsWith('Switch')) text='C_5'
    else {
      const topic=topics.find(item=>item.id===name)
      if (topic && !recalled.has(name)) {
        recalled.add(name)
        events.push({type:'user/message',data:{source:{kind:'personal-topic',topicId:name}}})
        answers.set(name,topic.decision)
      }
      text=answers.get(name)
    }
    return [...events,{type:'assistant/message',data:{text,usage:{inputTokens:1,outputTokens:2}}}]
  }
  t.mock.method(console,'log',()=>{})
  await testTopics({main:'fixture',home,rpc,prompt:x=>x,settled,answer:events=>events.at(-1).data.text,
    until:read=>read(),readTask:key=>tasks.get(key)})
  const report=JSON.parse(await readFile(new URL('personal-agent-topic-benchmark.json',home),'utf8'))
  assert.deepEqual(report.runs.map(r=>r.variant),['baseline','on-demand','on-demand','baseline'])
  assert.equal(answers.size,4)
  assert.equal(tasks.size,4)
  assert.equal(topics.length,0)
  assert.equal(report.averages.baseline.miss,5)
  assert.equal(report.runs[0].worker.miss,42)
})
