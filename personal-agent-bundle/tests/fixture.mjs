// Only loaded by the isolated test profile. No external model calls or owner records.
import { fromHost } from './runtime.mjs'
import { setTimeout as delay } from 'node:timers/promises'
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const { createUserMessage, LlmAdapter } = await fromHost('@deepseek-ai/dsh-llm')

const pressure=process.env.PERSONAL_TEST_PHASE==='compaction'
const rolling=process.env.PERSONAL_TEST_PHASE==='rolling'
const observed=new Set()
const continuity=process.env.PERSONAL_TEST_PHASE?.startsWith('continuity')
const workerStarted=Promise.withResolvers()
const releaseWorker=Promise.withResolvers()
const chatStarted=Promise.withResolvers()
const releaseChat=Promise.withResolvers()
let mainCalls=0
let continuationTarget
class LocalModel extends LlmAdapter {
  async resolveModel(provider,model) {
    return {provider,id:model,name:model,...(pressure||rolling?{context:{contextWindow:rolling?1000000:100000}}:{})}
  }
  async *stream({signal,tools=[],messages}) {
    const names=tools.map(tool=>tool.name)
    if(process.env.TELEMONO_FIXTURE==='1'&&JSON.stringify(messages).includes('CHECK_SHARED_FOLDER')){
      assert(names.includes('shared_directory'))
      const last=messages.at(-1)
      const result=JSON.stringify(last)
      const peer=last.role==='tool'?last.content?.find(b=>b.type==='text')?.text?.match(/\["([a-f0-9-]{36})"\]/)?.[1]:null
      if(last.role!=='tool'||peer){
        const args=JSON.stringify(peer?{action:'list',device_id:peer}:{action:'devices'})
        const call={id:'folder-'+messages.length,name:'shared_directory'}
        yield {type:'block-start',index:0,blockType:'tool-call'}
        yield {type:'tool-call-delta',index:0,...call,argumentsDelta:args}
        yield {type:'block-end',index:0,block:{type:'tool-call',...call,arguments:args}}
        yield {type:'finish',reason:{kind:'tool-calls'}}
        return
      }
      const text=result.includes('visible-fixture.txt')?'SHARED_OK':'SHARED_DENIED'
      yield {type:'block-start',index:0,blockType:'text'}
      yield {type:'text-delta',index:0,text}
      yield {type:'block-end',index:0,block:{type:'text',text}}
      yield {type:'finish',reason:{kind:'stop'}}
      return
    }
    if(process.env.TELEMONO_FIXTURE==='1'&&JSON.stringify(messages).includes('CHECK_ROUTED_READ')){
      assert(!names.includes('change_host'))
      if(messages.at(-1)?.role!=='tool'){
        const args=JSON.stringify({file_path:'marker.txt'})
        const call={id:'marker-'+messages.length,name:'read'}
        yield {type:'block-start',index:0,blockType:'tool-call'}
        yield {type:'tool-call-delta',index:0,...call,argumentsDelta:args}
        yield {type:'block-end',index:0,block:{type:'tool-call',...call,arguments:args}}
        yield {type:'finish',reason:{kind:'tool-calls'}}
        return
      }
      const text=JSON.stringify(messages.at(-1)).match(/MARKER_(REMOTE|LOCAL)/)?.[0]||'NO_MARKER'
      yield {type:'block-start',index:0,blockType:'text'}
      yield {type:'text-delta',index:0,text}
      yield {type:'block-end',index:0,block:{type:'text',text}}
      yield {type:'finish',reason:{kind:'stop'}}
      return
    }
    if(rolling){
      const body=JSON.stringify(messages)
      if(body.includes('HOLD_WORKER')){
        workerStarted.resolve()
        while(!signal.aborted) await delay(30)
        return
      }
      const summary=body.includes('CONTEXT CHECKPOINT COMPACTION')
      if(summary && body.includes('ROLL_2'))observed.add('crossed active task')
      if(summary && body.includes('ROLL_0'))observed.add('summarized')
      if(!summary && body.includes('ROLL_CHECKPOINT') && !body.includes('ROLL_0') &&
          [2,3,4,5,6,7,8].every(i=>body.includes('ROLL_'+i)))observed.add('replayed')
      const text=summary?'ROLL_CHECKPOINT':'OK'
      yield {type:'block-start',index:0,blockType:'text'}
      yield {type:'text-delta',index:0,text}
      yield {type:'block-end',index:0,block:{type:'text',text}}
      yield {type:'finish',reason:{kind:'stop'}}
      return
    }
    if(continuity) {
      const body=JSON.stringify(messages)
      if(names.includes('personal_task')){
        mainCalls++
        assert(body.includes('CHAT_C') && !body.includes('MORE_42'))
        if(continuationTarget && mainCalls===1){
          const args=JSON.stringify({action:'followup',task_id:continuationTarget,task:'AFTER_99'})
          const call={id:'continue-job',name:'personal_task'}
          yield {type:'block-start',index:0,blockType:'tool-call'}
          yield {type:'tool-call-delta',index:0,...call,argumentsDelta:args}
          yield {type:'block-end',index:0,block:{type:'tool-call',...call,arguments:args}}
          yield {type:'finish',reason:{kind:'tool-calls'}}
          return
        }
        if(!continuationTarget){
          chatStarted.resolve()
          await releaseChat.promise
        }
      }
      if(body.includes('CANCEL_THIS'))while(!signal.aborted)await delay(25)
      if(body.includes('BASE_17') && !body.includes('ADD_23')){
        workerStarted.resolve()
        await releaseWorker.promise
      }
      const text=['BASE_17','ADD_23','MORE_42','AFTER_99'].filter(k=>body.includes(k)).join('+')||'unexpected'
      yield {type:'block-start',index:0,blockType:'text'}
      yield {type:'text-delta',index:0,text}
      yield {type:'block-end',index:0,block:{type:'text',text}}
      yield {type:'finish',reason:{kind:'stop'}}
      return
    }
    if(pressure) {
      const main=names.includes('personal_task')
      const body=JSON.stringify(messages)
      const summary=body.includes('CONTEXT CHECKPOINT COMPACTION')
      if(!summary && !messages.some(m=>m.role==='tool')) {
        const args=JSON.stringify({file_path:main?'pressure.txt':'recent.txt'})
        const call={id:'read-pressure',name:'read'}
        yield {type:'block-start',index:0,blockType:'tool-call'}
        yield {type:'tool-call-delta',index:0,...call,argumentsDelta:args}
        yield {type:'block-end',index:0,block:{type:'tool-call',...call,arguments:args}}
        yield {type:'finish',reason:{kind:'tool-calls'}}
        return
      }
      if(main && !summary) {
        const result=messages.findLast(m=>m.role==='tool')?.content[0]?.text
        if(result?.includes('HEAD_CHECK') && result.includes('tool result middle pruned') && result.length===5159) observed.add('pruned')
      }
      if(summary && body.includes('WORKER_HISTORY')) observed.add('summary')
      if(!main && !summary && body.includes('<compacted-summary>') && body.includes('SHORT_CHECKPOINT') && body.includes('RECENT_TOOL_RESULT') && !body.includes('WORKER_HISTORY')) observed.add('replay')
      const text=summary?'SHORT_CHECKPOINT':'OK'
      yield {type:'block-start',index:0,blockType:'text'}
      yield {type:'text-delta',index:0,text}
      yield {type:'block-end',index:0,block:{type:'text',text}}
      yield {type:'finish',reason:{kind:'stop'}}
      return
    }
    if (names.includes('personal_task')) {
      for(const key of ['read','read_image','glob','grep','web_fetch','schedule_create','schedule_list','schedule_view','schedule_edit','propose_topic']) assert(names.includes(key),key)
    } else if (names.includes('read')) {
      assert(!names.some(n=>n.startsWith('schedule_')))
    }
    assert(!names.some(n=>['write','edit','bash','shell'].includes(n)))
    const latest=messages.filter(m=>m.role==='user' && m.source?.kind==='user').at(-1) ?? messages.filter(m=>m.role==='user').at(-1)
    const command=latest?.content.find(part=>part.type==='text')?.text
    if (command==='并行验证' && messages.at(-1)?.role!=='tool') {
      for(const [index,label] of ['对照电源','整理清单','汇总笔记'].entries()) {
        const args=JSON.stringify({action:'start',task:'独立验证 '+label,label,request_key:'parallel-'+index})
        const id='parallel-'+index
        yield {type:'block-start',index,blockType:'tool-call'}
        yield {type:'tool-call-delta',index,id,name:'personal_task',argumentsDelta:args}
        yield {type:'block-end',index,block:{type:'tool-call',id,name:'personal_task',arguments:args}}
      }
      yield {type:'finish',reason:{kind:'tool-calls'}}
      return
    }
    if (command?.startsWith('独立验证 ')) await delay(1500)
    if (command==='记住备份计划' && messages.at(-1)?.role!=='tool') {
      const args=JSON.stringify({alias:'备份计划',decision:'每周验证一次恢复',next_step:'选取测试数据'})
      const id='topic-draft'
      yield {type:'block-start',index:0,blockType:'tool-call'}
      yield {type:'tool-call-delta',index:0,id,name:'propose_topic',argumentsDelta:args}
      yield {type:'block-end',index:0,block:{type:'tool-call',id,name:'propose_topic',arguments:args}}
      yield {type:'finish',reason:{kind:'tool-calls'}}
      return
    }
    if (command==='验证取消' && messages.at(-1)?.role!=='tool') {
      const args=JSON.stringify({action:'start',task:'等待取消',label:'取消验证',request_key:'cancel-check'})
      const id='start-cancel'
      yield {type:'block-start',index:0,blockType:'tool-call'}
      yield {type:'tool-call-delta',index:0,id,name:'personal_task',argumentsDelta:args}
      yield {type:'block-end',index:0,block:{type:'tool-call',id,name:'personal_task',arguments:args}}
      yield {type:'finish',reason:{kind:'tool-calls'}}
      return
    }
    if (messages.some(m=>m.role==='user' && m.content.some(part=>part.text==='等待取消'))) {
      for(let i=0; i<300 && !signal?.aborted;i++) await delay(100)
    }
    const worker=messages.some(m=>m.role==='user' && m.content.some(part=>part.text==='模拟后台任务'))
    if (worker) {
      while (!signal?.aborted) {
        try { await access(join(process.env.DSH_HOME,'finish')); break } catch {}
        await delay(100)
      }
    }
    if (command==='慢速回复') await delay(2500)
    const text=worker && ['追加磁盘容量','补充兼容性'].every(t=>JSON.stringify(messages).includes(t))?'已包含磁盘容量和兼容性':
      command==='再聊别的'?'换个话题继续。':command==='第三个话题'?'好的，继续。':command==='帮我在后台整理一下存储方案。'?'好，我会把结果放在后台任务里。':
      command==='那下一步先做什么？'?'先把主对话和任务记录放在同一台主机上。这样换一台设备，也能看到之前的进度。':
      command==='以后手机也能接着聊吗？'?'可以。电脑和手机共用一条主对话，你在任意一端看过的任务结果都会同步。':
      command?.startsWith('这是第 ')?'这是一段用于检查长记录滚动与换行的示例。':
      command==='慢速回复'?'慢速回答已完成。':command==='紧接着问'?'收到后续消息。':worker?'测试结果：使用本地 SSD。':'继续聊天的回复。'
    yield {type:'block-start',index:0,blockType:'text'}
    yield {type:'text-delta',index:0,text}
    yield {type:'block-end',index:0,block:{type:'text',text}}
    yield {type:'finish',reason:{kind:'stop'}}
  }
}
export function installModel(ctx) {
  ctx.llm.registerAdapter(['personal-fixture'],new LocalModel())
}
export async function fixture(service, id) {
  const { agent, error } = await service.ctx.sessionController.resolveAgent(id)
  if(error) throw error
  const session = agent.session
  if(rolling){
    agent.model.select({provider:'personal-fixture',model:'fixture'})
    let job
    for(let i=0;i<9;i++){
      if(i===2){
        job=await service.start(agent,{task:'HOLD_WORKER',label:'anchor',requestKey:'anchor',callId:'anchor'})
        await workerStarted.promise
      }
      const idle=new Promise(resolve=>{
        const off=service.ctx.on('agent/status',({agent:a,status})=>{
          if(a===agent && status==='idle'){off();resolve()}
        })
      })
      agent.followup(createUserMessage({source:{kind:'user'},content:[{type:'text',text:'ROLL_'+i+'历史消息'.repeat(6000)}]}))
      await idle
    }
    await service.cancel(agent,job.id)
    const events=await session.readEvents(0,session.seq)
    assert.equal(events.filter(e=>e.type==='compaction/summary').length,1)
    assert(events.some(e=>e.type==='user/message' && e.data.content[0]?.text?.startsWith('ROLL_0')))
    assert.deepEqual([...observed],['summarized','replayed'])
    console.log('PERSONAL_FIXTURE_READY')
    return
  }
  if(continuity){
    agent.model.select({provider:'personal-fixture',model:'fixture'})
    const wait=async job=>{
      for(let n=0;n<200;n++){
        const row=service.list(agent,job.id)
        if(row.state!=='running'&&row.state!=='starting'){
          assert.equal(row.state,'completed',row.detail)
          assert.equal(row.childSessionId,job.childSessionId)
          return row
        }
        await delay(50)
      }
      throw Error('Worker did not settle')
    }
    const send=(job,text,key=text)=>service.followup(agent,job.id,text,key,AbortSignal.timeout(10000))
    if(process.env.PERSONAL_TEST_PHASE==='continuity'){
      const job=await service.start(agent,{task:'BASE_17',label:'continuity',requestKey:'first',callId:'first'})
      await workerStarted.promise
      try { await Promise.all([send(job,'ADD_23'),send(job,'ADD_23')]) } finally {releaseWorker.resolve()}
      const first=await wait(job)
      assert.equal(first.result,'BASE_17+ADD_23')
      assert.equal(first.followupCount,1)
      await assert.rejects(send(job,'bad','ADD_23'),/different/)
      agent.followup(createUserMessage({source:{kind:'user'},content:[{type:'text',text:'CHAT_C'}]}))
      await chatStarted.promise
      let second
      try {
        await send(job,'MORE_42')
        second=await wait(job)
      } finally { releaseChat.resolve() }
      assert.equal(second.attempt,2)
      assert.equal(second.result,'BASE_17+ADD_23+MORE_42')
    } else {
      const [job]=service.list(agent)
      assert.equal(job.attempt,2)
      await send(job,'MORE_42')
      continuationTarget=job.id
      const idle=new Promise(resolve=>{
        const off=service.ctx.on('agent/status',({agent:a,status})=>{
          if(a===agent && status==='idle'){off();resolve()}
        })
      })
      agent.followup(createUserMessage({source:{kind:'user'},content:[{type:'text',text:'CHAT_C continue'}]}))
      await idle
      const third=await wait(job)
      assert.equal(third.attempt,3)
      assert.equal(third.result,'BASE_17+ADD_23+MORE_42+AFTER_99')
      assert.equal(third.followupCount,3)
      await service.perform({action:'seen',id:job.id,attempt:2})
      assert(!service.tasks.get(job.id).userSeenAt)
      await service.perform({action:'followup',id:job.id,text:'CANCEL_THIS',key:crypto.randomUUID()})
      assert.equal((await service.cancel(agent,job.id)).state,'cancelled')
      await assert.rejects(send(job,'UNEXPECTED'),/cannot currently/)
    }
    await delay(300)
    assert.equal(mainCalls,process.env.PERSONAL_TEST_PHASE==='continuity'?1:2)
    await service.ctx.sessions.flush(session)
    console.log('PERSONAL_FIXTURE_READY')
    return
  }
  if(pressure) {
    agent.model.select({provider:'personal-fixture',model:'fixture'})
    const idle=new Promise(resolve=>{
      const off=service.ctx.on('agent/status',({agent:a,status})=>{
        if(a===agent && status==='idle'){off();resolve()}
      })
    })
    agent.followup(createUserMessage({source:{kind:'user'},content:[{type:'text',text:'read pressure'}]}))
    await idle
    assert(observed.has('pruned'),'main result not pruned')
    const job=await service.start(agent,{task:'WORKER_HISTORY'+'测试数据'.repeat(5000),label:'压力测试',requestKey:'pressure',callId:'pressure'})
    for(let i=0;i<300;i++){
      const row=service.tasks.get(job.id)
      if(row.state==='completed') break
      assert(['starting','running'].includes(row.state),row.detail)
      await delay(100)
    }
    assert.equal(service.tasks.get(job.id).state,'completed')
    assert.deepEqual([...observed],['pruned','summary','replay'])
    console.log('PERSONAL_FIXTURE_READY')
    return
  }
  if (process.env.PERSONAL_TEST_PHASE.startsWith('timers')) {
    const api=service.ctx.schedule
    const run=(name,args={})=>service.schedule(api,'schedule_'+name,args,{agent,signal:new AbortController().signal})
    if (process.env.PERSONAL_TEST_PHASE==='timers') {
      agent.model.select({provider:'personal-fixture',model:'fixture'})
      const foreign=await api.create({title:'outside',prompt:'not owned',timing:{kind:'after',after_seconds:3600},target:{kind:'session',sessionId:id}})
      assert.deepEqual(await run('list'),[])
      await assert.rejects(run('view',{id:foreign.id}))
      await assert.rejects(run('edit',{id:foreign.id,action:'delete',expectedUpdatedAt:foreign.updatedAt}))
      const daily=await run('create',{title:'daily',prompt:'hello',daily:'09:00',time_zone:'Asia/Shanghai'})
      assert.equal(daily.kind,'daily')
      const paused=await run('edit',{id:daily.id,action:'pause',expectedUpdatedAt:daily.updatedAt})
      assert.equal(paused.status,'paused')
      const updated=await run('edit',{id:daily.id,action:'update',title:'revised',expectedUpdatedAt:paused.updatedAt})
      assert.equal(updated.title,'revised')
      assert((await run('edit',{id:daily.id,action:'delete',expectedUpdatedAt:updated.updatedAt})).deleted)
      const once=await run('create',{title:'once',prompt:'测试定时唤醒',after_seconds:15})
      assert.equal(once.status,'active')
      await service.ctx.sessions.flush(session)
    } else {
      const list=await run('list')
      assert.equal(list.length,1)
      assert.equal(list[0].title,'once')
      for(let n=0;n<150;n++){
        const events=await session.readEvents()
        if (events.some(e=>e.type==='turn/end')) break
        await delay(200)
      }
      const events=await session.readEvents()
      assert.equal(events.filter(e=>e.type==='user/message' && e.data.source.kind==='schedule' &&
        e.data.content.some(p=>p.text?.includes('测试定时唤醒'))).length,1)
      assert.equal(events.filter(e=>e.type==='turn/start').length,1)
      assert(events.some(e=>e.type==='assistant/message'))
      assert.equal((await run('view',{id:list[0].id})).status,'ended')
    }
    console.log('PERSONAL_FIXTURE_READY')
    return
  }
  if (process.env.PERSONAL_TEST_PHASE!=='initial') {
    assert(service.ctx.agents.turnBoundaryOf(session).lastTurn > 0)
    if (process.env.PERSONAL_TEST_PHASE==='pending') {
      await service.propose(agent,{alias:'重启草稿',decision:'还未确认'})
      await service.start(agent,{task:'等待取消',label:'重启验证',requestKey:'restart-test',callId:'restart-test'})
    }
    console.log('PERSONAL_FIXTURE_READY')
    return
  }
  agent.model.select({provider:'personal-fixture',model:'fixture'})
  const catalog=await service.catalog({action:'topics'})
  await service.catalog({action:'save',revision:catalog.revision,topic:{
    id:'fixture-topic',aliases:['手机也能接着聊'],version:1,source:'fixture',decision:'同步主会话'
  }})
  const count=Number(process.env.PERSONAL_TEST_TURNS)
  for (let turn=1;turn<=count;turn++) {
    const question = turn===17 ? '帮我在后台整理一下存储方案。' :
      turn===count ? '那下一步先做什么？' : turn===count-1 ? '以后手机也能接着聊吗？' : '这是第 '+turn+' 条阅读位置测试。'
    const idle=new Promise(resolve=>{
      const stop=service.ctx.on('agent/status',({agent:subject,status})=>{
        if (subject===agent && status==='idle') { stop(); resolve() }
      })
    })
    agent.followup(createUserMessage({source:{kind:'user'},content:[{type:'text',text:question}]}))
    await idle
    assert.equal(service.ctx.agents.turnBoundaryOf(session).lastTurn,turn)
    if (turn===17) {
      const args={ task:'模拟后台任务',label:'存储方案调研',requestKey:'fixture',callId:'fixture-call' }
      const [a,b]=await Promise.all([service.start(agent,args),service.start(agent,args)])
      assert.equal(a.id,b.id)
      assert.throws(()=>service.start(agent,{...args,task:'不同的请求'}))
    }
    if (turn%50===0) console.error('Prepared turns',turn)
  }
  await service.ctx.sessions.flush(session)
  console.log('PERSONAL_FIXTURE_READY')
}
