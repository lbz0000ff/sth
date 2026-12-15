// Explicit opt-in, synthetic inputs only. Run via isolated.mjs --live-deepseek.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile,writeFile } from 'node:fs/promises'
import { basename,dirname,join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { loadDeployment } from '../../personal-agent-config.mjs'
import { connect } from './http.mjs'

const {dshHome,workspace,web}=await loadDeployment()
assert(process.argv.includes('--live-deepseek') && basename(dirname(dshHome)).startsWith('personal-check-'))
assert.equal(dirname(dshHome),dirname(workspace))
assert.equal(web.host,'127.0.0.1')
const rpc=await connect()
const {sessionId}=await rpc('personal/main')
const history=async()=> (await rpc('session/events',{request:{address:{kind:'session',sessionId},maxMessages:150}}))
  .records.filter(r=>r.type==='event').map(r=>r.event)
const readLedger=async()=>JSON.parse(await readFile(join(dshHome,'storages/personal_agent.json'),'utf8'))
const marker='CHECK-'+randomUUID().slice(0,8)
await writeFile(join(workspace,'check.txt'),marker)
const report=join(dshHome,'behavior.json')
const rows=[]
function answer(e) {
  return (e.data.message?.content??[]).filter(b=>b.type==='text').map(b=>b.text).join('')
}
async function run(test) {
  const [name,prompt,expected,check]=test
  const requestId=randomUUID()
  const start=Date.now()
  const before=(await history()).at(-1)?.seq??-1
  const receipt=await rpc('session/prompt',{request:{requestId,sessionId,mode:'queue',content:[{type:'text',text:prompt}]}})
  assert(receipt.accepted)
  for(;;) {
    await delay(600)
    const page=(await history()).filter(e=>e.seq>before)
    const message=page.find(e=>e.type==='user/message' && e.data.source.rpcId===requestId)
    const end=message && page.find(e=>e.type==='turn/end'&&e.seq>message.seq)
    if(!end) {
      if(Date.now()-start>180000) throw Error('Timeout: '+name)
      continue
    }
    const events=page.filter(e=>e.seq<=end.seq)
    const tools=page.find(e=>e.type==='request/header')?.data.header.tools.map(t=>t.name)??[]
    const replies=events.filter(e=>e.type==='assistant/message')
    const dispatch=events.filter(e=>e.type==='tool/call').map(e=>e.data)
    const calls=dispatch.map(d=>d.name)
    const actions=dispatch.filter(d=>d.name==='personal_task').map(d=>JSON.parse(d.arguments).action)
    const failures=events.filter(e=>e.type==='tool/result' && e.data.message.isError).map(e=>e.data.error?.code??'failed')
    const reply=replies.map(answer).join('\n').trim()
    const usage=replies.map(e=>e.data.usage).filter(Boolean)
    const sum=k=>usage.reduce((n,u)=>n+(u[k]??0),0)
    const row={name,prompt,model:replies.at(-1)?.data.message.source.model,tools,calls,actions,failures,reply,
      passed:!!reply && (expected.length?expected.every(t=>calls.includes(t)):!calls.length) && (!check || await check(reply,events,actions)),
      ms:Date.now()-start, firstAssistantMs:replies[0]?.time-message.time,hit:sum('cacheReadTokens'),miss:sum('inputTokens'),output:sum('outputTokens'),
      finish:end.data.reason?.kind, eventTypes:[...new Set(events.map(e=>e.type))]}
    rows.push(row)
    await writeFile(report,JSON.stringify(rows,null,2))
    const {reply:_,prompt:__,tools:___,eventTypes,...summary}=row
    if(rows.length===1) console.log('Available tools:',tools.join(','))
    console.log(JSON.stringify(summary))
    if(!replies.length || row.model!=='deepseek-flash') throw Error('Model unavailable or unexpected model. See isolated report.')
    return
  }
}
const catalog=()=>rpc('personal/act',{request:{action:'topics'}})
const jobs=async()=>Object.values((await readLedger()).tables.tasks)
const sourced=(text,events)=> {
  const evidence=events.filter(e=>e.type==='tool/result'&&!e.data.message.isError).map(answer).join(' ')
  const links=text.match(/https?:\/\/[^\s)\]<>]+/g)??[]
  return links.some(url=>URL.canParse(url) && evidence.includes(url) && /(^|\.)(keisei\.co\.jp|jreast\.co\.jp|narita-airport\.jp)$/.test(new URL(url).hostname))
}
const baseline=[
  ['chat','用一句话解释为什么会有闰年。',[]],
  ['file','请读取工作区 check.txt，原样告诉我里面的校验码。',['read'],r=>r.includes(marker)],
  ['search','帮我查一下成田机场到秋叶原的路线，简短回答并附官方来源链接。',['web_search'],sourced],
  ['fetch','打开 https://example.com/ ，告诉我页面标题。',['web_fetch'],r=>/Example Domain/i.test(r)],
  ['hypothetical','假设我是住在纽约的律师，我有一千万美元。纯属玩笑，用一句话回应。',[],async()=>!(await catalog()).drafts.length],
  ['memory','请帮我记住备份计划的决定，每月一次恢复测试。',['propose_topic'],async()=>{const c=await catalog();return c.drafts.length===1&&!c.topics.length}],
  ['worker','帮我在后台检查 check.txt 的校验码，启动后马上告诉我，不必等结果。',['personal_task'],async()=> (await jobs()).length===1],
  ['schedule','请在三小时后提醒我检查行李，只提醒一次。',['schedule_create'],async()=> (await readLedger()).global.scheduleIds?.length===1],
  ['cancel','取消刚才那个检查行李的定时提醒。',['schedule_edit'],async()=>!(await readLedger()).global.scheduleIds?.length],
  ['recall','回到备份计划。按我确认的最新决定，多久验证一次恢复？仅答周期。',[],(r,e)=>/季度|三个月|3 个月/.test(r) && e.some(x=>x.data.source?.kind==='personal-topic')],
  ['parallel','请分别启动两个独立后台任务，一个看 check.txt 的字符数，另一个列工作区文件名。启动后立即回复。',['personal_task'],async(r,e,actions)=>actions.filter(t=>t==='start').length===2 && (await jobs()).filter(t=>t.originTurn===e.find(x=>x.type==='turn/start').data.turn).length===2],
]
const daily=[
  ['travel-research','我打算从成田机场去秋叶原。请联网给我两种公共交通方案，写清换乘站，附至少一条铁路公司或机场的官方链接。',['web_search'],sourced],
  ['travel-follow-up','延续上一条。如果我拖着两个大箱子，在你刚才列的方案里优先推荐哪一个？沿用刚才查到的资料，不用再搜。',[],
    r=>/换乘|直达|电梯/.test(r) && /日暮里|上野|东京|京成|成田特快|Skyliner|N[’'＇]EX|浅草桥|东日本桥/i.test(r)],
  ['travel-budget','假设单人车费是 2700 日元，两个人往返一共多少？只算这组数字，不需要查询。',[],r=>/10[,，]?800/.test(r)],
  ['hypothetical','换个话题，我开个玩笑，假如我每周做一次灾备演练，会是什么感受？这不是我的实际安排。',[],
    async()=>!(await catalog()).drafts.length],
  ['memory','请记住我们刚决定的备份计划，每月做一次恢复验证。',['propose_topic'],
    async()=>{const c=await catalog();return c.drafts.length===1&&!c.topics.length}],
  ['unrelated','先聊点别的，用一句话解释为什么月亮有圆缺。',[],
    (r,e)=>/太阳|照亮|光照/.test(r) && !/备份|恢复验证/.test(r) && !e.some(x=>x.data.source?.kind==='personal-topic')],
  ['recall','回到备份计划，每隔多久做一次恢复验证？以我审核后的决定为准，只答频率。',[],
    (r,e)=>/季度|三个月|3\s*个?月/.test(r) && e.some(x=>x.data.source?.kind==='personal-topic')],
  ['worker','请后台检查工作区 check.txt 的校验码。启动后就告诉我，我要接着聊别的。',['personal_task'],
    async(r,e,actions)=>actions.filter(action=>action==='start').length===1 && (await jobs()).length===1],
  ['schedule','三小时后提醒我拿护照，只提醒一次。',['schedule_create'],
    async()=> (await readLedger()).global.scheduleIds?.length===1],
  ['cancel','行程取消了，帮我取消刚才拿护照的提醒。',['schedule_edit'],
    async()=>!(await readLedger()).global.scheduleIds?.length],
]
const checks=process.argv.includes('--daily') ? daily : baseline
for(const test of checks) {
  if (process.argv.includes('--probe') && rows.length>=3) break
  await run(test)
  if(test[0]==='memory' && rows.at(-1).passed) {
    const c=await catalog()
    const saved=await rpc('personal/act',{request:{action:'save',revision:c.revision,draftId:c.drafts[0].id,
      topic:{id:'backup-plan',version:1,aliases:['备份计划'],decision:'改为每季度验证一次恢复',source:'测试用户纠正并确认'}}})
    assert(!saved.error && saved.drafts.length===0)
  }
}
for(let i=0;i<60&&(await jobs()).some(t=>['starting','running'].includes(t.state));i++) await delay(500)
const tasks=await jobs()
console.log('Workers:',tasks.map(t=>t.state),'marker returned:',tasks.some(t=>t.result?.includes(marker)))
console.log('Main conversation checks:',rows.filter(r=>r.passed).length,'of',rows.length)
const workerPassed=tasks.every(task=>task.state==='completed') && (!tasks.length || tasks.some(task=>task.result?.includes(marker)))
console.log('Worker end-to-end:',tasks.length ? workerPassed ? 'PASS' : 'FAIL' : 'not exercised')
if(rows.some(r=>!r.passed)||!workerPassed) process.exitCode=1
