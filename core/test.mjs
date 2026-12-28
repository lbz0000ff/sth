import {serve,request} from './local.mjs'
import {execFile} from 'node:child_process'
import {mkdtemp,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
const root=await mkdtemp(join(tmpdir(),'p8443-'))
const source=resolve(process.env.TELEMONO_DSH||process.env.PROJECT8443_DSH||'deepseek-harness')
let id,coreId
const requestId=randomUUID()
for(let run=0;run<2;run++){
  const service=await serve(root,source,true,undefined,run?['build-box','lab-box']:[])
  const api={call:(method,params)=>request(root,method,params)}
  
  try{
    await assert.rejects(serve(root,source,true),{code:'EADDRINUSE'})
    const info=await api.call('status')
    assert.equal(info.web,false)
    assert.ok(info.coreId)
    if(!run)coreId=info.coreId
    else assert.equal(info.coreId,coreId)
    const workspaces=await api.call('workspaces')
    assert.equal(workspaces.filter(w=>w.main).length,1)
    assert.equal(workspaces.length,run?2:1)
    const expanded=await api.call('workspaces',{path:root})
    assert.equal(expanded.length,2)
    assert.equal(expanded.find(w=>w.main).id,workspaces.find(w=>w.main).id)
    await assert.rejects(api.call('workspaces',{path:'ssh://invalid'}))
    const bundles=await api.call('bundles')
    assert(bundles.some(b=>b.name==='@local/dsh-personal-agent'&&b.enabled))
    assert(!bundles.some(b=>b.name==='@deepseek-ai/dsh-web-app'&&b.enabled))
    const envs=await api.call('environments')
    assert.equal(envs.available,!!run)
    assert.deepEqual(envs.items.map(item=>item.handle).sort(),run?['ssh-build-box','ssh-lab-box']:[])
    console.log('PASS workspace registration, pinned session, DSH bundle inventory')
    if(!run)id=info.sessionId
    else assert.equal(info.sessionId,id)
    const files=await readdir(join(root,'home/profiles/telemono/node_modules/@local/dsh-personal-agent'))
    assert(!files.some(x=>/client|css|jsx|html/.test(x)))
    assert.deepEqual((await api.call('tasks')).tasks,[])
    const sent=await api.call('prompt',{text:'再聊别的',requestId})
    assert.equal(sent.accepted,true)
    assert.equal(sent.requestId,requestId)
    let history
    for(let i=0;i<80;i++){
      await delay(100)
      history=await api.call('history')
      if(history.items.some(x=>x.role==='assistant'))break
    }
    assert.deepEqual(history.items.map(x=>x.text),['再聊别的','换个话题继续。'])
    assert.equal((await api.call('history',{after:history.seq})).items.length,0)
    assert.equal((await api.call('search',{query:'换个话题'})).items.length,1)
    await assert.rejects(api.call('prompt',{text:''}))
    if(run){
      const invoke=(args,stdin='')=>new Promise((ok,no)=>{
        const p=execFile(process.execPath,[join(import.meta.dirname,'index.mjs'),...args],{env:{...process.env,TELEMONO_HOME:root},timeout:15000},(err,stdout,stderr)=>err?no(err):ok(stdout+stderr))
        p.stdin.end(stdin)
      })
      const fake='fixture-'+randomUUID()
      await assert.rejects(invoke(['key','set'],'two\nlines'))
      const saved=await invoke(['key','set'],fake+'\r\n')
      assert(!saved.includes(fake))
      assert.deepEqual(JSON.parse(await invoke(['key','status'])),{provider:'deepseek-official',apiKeyConfigured:true,verified:false})
      assert.match(await invoke(['run','再聊别的']),/换个话题继续/)
      console.log('PASS stdin-only credential setup, masked status, one-shot CLI')
      const out=await new Promise((ok,no)=>{
        const p=execFile(process.execPath,[join(import.meta.dirname,'index.mjs'),'chat'],{env:{...process.env,TELEMONO_HOME:root},timeout:15000},(err,stdout)=>err?no(err):ok(stdout))
        p.stdin.end('紧接着问\n/exit\n')
      })
      assert.match(out,/收到后续消息/)
      await api.call('prompt',{text:'并行验证'})
      let tasks
      for(let i=0;i<120;i++){
        await delay(150)
        tasks=(await api.call('tasks')).tasks
        if(tasks.length===3 && tasks.every(t=>t.state==='completed'))break
      }
      assert.deepEqual(tasks.map(t=>t.state),Array(3).fill('completed'))
      assert.equal(new Set(tasks.map(t=>t.childSessionId)).size,3)
      console.log('PASS CLI chat, three independent workers')
    }
    console.log('PASS',run?'restart, same session, retry deduplication':'no Web, tasks, native prompt, response, cursor')
  }finally{await service.close()}
}



