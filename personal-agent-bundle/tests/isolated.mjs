import assert from 'node:assert/strict'
import { connect } from './http.mjs'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, readFile, writeFile, copyFile, readdir, open } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { loadDeployment, dshCliArgs, deploymentEnv } from '../../personal-agent-config.mjs'

const { dshSource, dshHome:ownerHome, cliArgs } = await loadDeployment()
const live = process.argv.includes('--live-deepseek')
const root = await mkdtemp(join(tmpdir(),'personal-check-'))
const dshHome = join(root,'home')
const workspace = join(root,'workspace')
const profile = join(dshHome,'profiles/web')
const bundle = join(profile,'node_modules/@local/dsh-personal-agent')
const source = fileURLToPath(new URL('../',import.meta.url))
const preview = join(dshHome,'design-preview')
await Promise.all([bundle,workspace,preview].map(path=>mkdir(path,{recursive:true})))
const socket=createServer()
socket.listen(0,'127.0.0.1')
await once(socket,'listening')
const web={host:'127.0.0.1',port:socket.address().port}
socket.close()
const config=join(root,'config.json')
await writeFile(config,JSON.stringify({workspace,dshHome,dshSource,web}))
await writeFile(join(profile,'package.json'),JSON.stringify({name:'dsh-profile-web',private:true,
  dependencies:{'@local/dsh-personal-agent':'file:'+bundle},
  dsh:{profile:{bundles:['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app','@local/dsh-personal-agent']}}}))
await writeFile(join(profile,'cordis.yml'),'[]\n')
// Use DSH's own credential service. Never copy or print a secret.
const liveConfig = '- id: credentials\n  name: "@deepseek-ai/dsh-credentials-local"\n  config:\n    watch: false\n    path: '+JSON.stringify(join(ownerHome,'.credentials.yaml'))+'\n- id: agent-default-model\n  name: "@deepseek-ai/dsh-agent-default-model"\n  config:\n    provider: deepseek-official\n    model: deepseek-flash\n'
await writeFile(join(profile,'cordis.patch.yml'),live ? liveConfig : '- id: agent-default-model\n  name: "@deepseek-ai/dsh-agent-default-model"\n  config:\n    provider: personal-fixture\n    model: fixture\n')
await mkdir(join(bundle,'locale'))
for(const file of await readdir(source)) {
  if (/\.(mjs|js|yml|css|svg|json)$/.test(file)) await copyFile(join(source,file),join(bundle,file))
}
for(const file of ['zh.json','en.json']) await copyFile(join(source,'locale',file),join(bundle,'locale',file))
if (!live) {
  if(process.argv.includes('compaction')) {
    const patch=join(bundle,'cordis.patch.yml')
    await writeFile(patch,(await readFile(patch,'utf8')).replaceAll(
      "name: '@deepseek-ai/dsh-compaction-basic'",
      "name: '@deepseek-ai/dsh-compaction-basic'\n                config: { thresholdRatio: 0.06, retainTokens: 128, headroomTokens: 4096 }"))
    await writeFile(join(workspace,'pressure.txt'),'HEAD_CHECK\n'+'模型上下文压力测试数据。'.repeat(5).concat('\n').repeat(480)+'TAIL_CHECK')
    await writeFile(join(workspace,'recent.txt'),'RECENT_TOOL_RESULT'.repeat(80))
  }
  await copyFile(join(source,'tests/fixture.mjs'),join(bundle,'fixture.mjs'))
  const host=join(bundle,'host.mjs')
  await writeFile(host,"import {fixture,installModel} from './fixture.mjs'\n"+(await readFile(host,'utf8'))
    .replace("'agents', 'sessionController'", "'llm', 'schedule', 'agents', 'sessionController'")
    .replace('let startup','let startup; installModel(this.ctx)')
    .replace('void this.ensureMain().catch','void this.ensureMain().then(id=>fixture(this,id)).catch(e=>{ console.error(e); console.log("FIXTURE_FAILED") }).catch'))
}
const env={PERSONAL_TEST_TURNS:process.argv.includes('empty')?'0':process.argv.includes('long')?'280':'24',...deploymentEnv({dshHome,workspace}),PERSONAL_AGENT_CONFIG:config,
  DSH_PERSONAL_ROLLING:process.argv.includes('rolling')?'task-aware':'off'}
const log=join(dshHome,'web.stdout.log')
console.log('Isolated previews:',preview)
let server
async function launch(phase) {
  const fd=await open(log,'w')
  const entry=['compaction','rolling'].includes(phase)||phase.startsWith('continuity')||process.argv.includes('worker-ui')?cliArgs:dshCliArgs
  server=spawn(process.execPath,[...entry,'web','--no-open','--host',web.host,'--port',String(web.port)],{
    env:{...env,PERSONAL_TEST_PHASE:phase},cwd:dshSource,windowsHide:true,stdio:['ignore',fd.fd,'pipe']})
  await fd.close()
  server.stderr.on('data',d=>console.error(d.toString().replace(/https?:\/\/\S+/g,'[url]').slice(0,450)))
  const deadline=Date.now()+180000
  for (;;) {
    const text=await readFile(log,'utf8')
    if(text.includes('FIXTURE_FAILED')) throw Error('Fixture failed in '+phase)
    if((live || text.includes('PERSONAL_FIXTURE_READY')) && text.includes('dsh web:')) break
    if(server.exitCode!==null || Date.now()>deadline) throw Error('Fixture did not start')
    await delay(300)
  }
}
async function stop() {
  if (!server || server.exitCode!==null || server.signalCode!==null) return
  const done=once(server,'exit')
  server.kill()
  await done
}
async function checkRestart() {
  const ledger=async()=>JSON.parse(await readFile(join(dshHome,'storages/personal_agent.json'),'utf8'))
  const before=await ledger()
  const previous=Object.values(before.tables.tasks).find(t=>t.requestKey==='fixture')
  assert(previous.userSeenAt)
  await stop()
  await launch('pending')
  for(let i=0;i<40;i++) {
    const active=Object.values((await ledger()).tables.tasks).find(t=>t.requestKey==='restart-test')
    if (active?.state==='running') break
    await delay(100)
  }
  const interrupted=Object.values((await ledger()).tables.tasks).find(t=>t.requestKey==='restart-test')
  assert.equal(interrupted.state,'running')
  await stop()
  await launch('recovery')
  const rpc=await connect({dshHome,web})
  assert.equal((await rpc('personal/main')).sessionId,before.global.mainSessionId)
  const refreshed=await ledger()
  const rows=Object.values(refreshed.tables.tasks)
  assert.equal(rows.filter(t=>t.requestKey==='restart-test').length,1)
  assert.equal(refreshed.tables.tasks[interrupted.id].state,'interrupted')
  assert.equal(refreshed.tables.tasks[previous.id].userSeenAt,previous.userSeenAt)
  const notes=await rpc('personal/act',{request:{action:'topics'}})
  assert(notes.topics.some(t=>t.decision==='每月验证一次恢复'))
  assert(notes.drafts.some(d=>d.alias==='重启草稿'))
  assert(!notes.topics.some(t=>t.aliases.includes('重启草稿')))
  console.log('PASS two restarts, interrupted worker, preserved main, read receipt, confirmed note and unapproved draft')
}
try {
  if (!live && process.argv.includes('mobile-gateway')) {
    await launch('initial')
    const {verify}=await import('../../mobile/verify.mjs')
    await verify({web,dshHome,dshSource})
  } else if (!live && process.argv.includes('desktop')) {
    await launch('initial')
    await writeFile(join(dshHome,'web-'+web.port+'.pid'),String(server.pid))
    const shell=spawn(process.env.TELEMONO_ELECTRON || process.env.LIUSHENG_ELECTRON || join(source,'../desktop/node_modules/electron/dist/electron.exe'),
      [join(source,'../desktop')],{env:{...env,TELEMONO_TEST_HOME:dshHome,LIUSHENG_TEST_HOME:dshHome},windowsHide:true,stdio:'ignore'})
    const [code]=await once(shell,'exit')
    assert.equal(code,0)
    const metrics=JSON.parse(await readFile(join(dshHome,'desktop-metrics.json'),'utf8'))
    assert.equal(metrics.throttled,true)
    assert.equal(metrics.tooltip,true)
    console.log('Desktop ready (ms)',metrics.readyMs)
    assert.equal(server.exitCode,null)
    console.log('PASS hidden desktop, personal UI ready, close to background, original service alive')
  } else if (!live && process.argv.includes('rolling')) {
    await launch('rolling')
    console.log('PASS early rolling checkpoint, recent raw messages and original log')
  } else if (!live && process.argv.includes('continuity')) {
    await launch('continuity')
    await stop()
    await launch('continuity-restart')
    console.log('PASS running followup, cold reuse, deduplication and restart')
  } else if (!live && process.argv.includes('compaction')) {
    await launch('compaction')
    console.log('PASS main tool result pruning and worker checkpoint replay')
  } else if (!live && process.argv.includes('timers')) {
    await launch('timers')
    await stop()
    await launch('timers-restart')
    console.log('PASS real scheduler, scoped edits, restart and timed delivery')
  } else {
    await launch('initial')
    const child=spawn(process.execPath,[join(source,live?'tests/behavior.mjs':'tests/browser.mjs'),...(live?[]:['fixture']),...process.argv.slice(2)],{env,windowsHide:true,stdio:'inherit'})
    const [code]=await once(child,'exit')
    process.exitCode=code??1
    if(!live && code===0 && process.argv.includes('restart')) await checkRestart()
  }
} finally { await stop() }
