import {serve,request} from './local.mjs'
import {mkdtemp,cp,readFile,writeFile} from 'node:fs/promises'
import {prepare} from './boot.mjs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const source=resolve(process.env.TELEMONO_DSH||'deepseek-harness')
const {chromium}=createRequire(join(source,'apps/web/package.json'))('playwright')
const root=await mkdtemp(join(tmpdir(),'telemono-web-'))
const socket=createServer().listen(0,'127.0.0.1')
await once(socket,'listening')
const port=socket.address().port
await new Promise(r=>socket.close(r))
const {bundle}=await prepare(root,source,true,port)
const profile=resolve(bundle,'../../..')
const meta=join(profile,'package.json')
const manifest=JSON.parse(await readFile(meta,'utf8'))
const fixture='@fixture/telemono-space'
const dest=join(profile,'node_modules',fixture)
await cp('plugins/fixtures/space',dest,{recursive:true})
manifest.dependencies[fixture]='file:'+dest
manifest.dsh.profile.bundles.push(fixture)
await writeFile(meta,JSON.stringify(manifest))
const service=await serve(root,source,true,port,['fixture-local','build-box'])
const call=(m,p)=>request(root,m,p)
let browser,id
try{
  const status=await call('status')
  assert.equal(status.web,true)
  id=status.sessionId
  const entry=await call('ui-entry')
  const auth=await fetch(entry,{redirect:'manual'})
  assert.equal(auth.status,303)
  const result=await fetch(new URL('/api/personal/main',entry),{
    method:'POST',headers:{'content-type':'application/json',cookie:auth.headers.get('set-cookie').split(';')[0]},
    body:JSON.stringify({type:'client-request',rpcId:randomUUID(),method:'personal/main',payload:{args:{}}})
  })
  assert.equal((await result.json()).result.value.sessionId,id)
  console.log('PASS same DSH main session over IPC and Web')
  await call('prompt',{text:'再聊别的'})
  browser=await chromium.launch({channel:'msedge'})
  const page=await browser.newPage()
  await page.goto(entry).catch(()=>{throw Error('Web navigation failed')})
  await page.waitForSelector('.pa-presence[data-ready=true]',{state:'attached'})
  await page.locator('[data-chat-flow]').getByText('换个话题继续。',{exact:false}).first().waitFor()
  console.log('PASS CLI reply in full UI')
  page.setDefaultTimeout(9000)
  const button=name=>page.getByRole('button',{name,exact:true}).first()
  const unread=await page.evaluate(()=>{
    let snapshot
    window.addEventListener('telemono:unread',event=>{snapshot=event.detail},{once:true})
    document.documentElement.setAttribute('data-telemono-archive','')
    window.dispatchEvent(new Event('telemono:archive-ready'))
    window.dispatchEvent(new Event('telemono:open-tasks'))
    return snapshot
  })
  assert.deepEqual(unread,[])
  await page.locator('.pa-dialog[data-panel="tasks"]').waitFor()
  await button('主对话').click()
  await page.locator('.pa-dialog').waitFor({state:'detached'})
  console.log('PASS native unread baseline and notification click opens task list')
  await button('提醒一览').click()
  await page.locator('.pa-agenda h2').waitFor()
  await button('返回').click()
  const picker=page.waitForEvent('filechooser')
  await button('添加附件').click()
  await (await picker).setFiles([])
  await page.locator('[data-composer-input]').first().click()
  await page.keyboard.insertText('紧接着问')
  await button('发送消息').click()
  await page.getByText('收到后续消息。',{exact:true}).first().waitFor()
  const history=await call('history')
  assert.deepEqual(history.items.map(r=>r.text),['再聊别的','换个话题继续。','紧接着问','收到后续消息。'])
  console.log('PASS plugin page, attachment picker, UI reply in CLI history')
  for(const kind of ['page','drawer','preview']){
    await button('fixture-'+kind).click()
    const body=button('Close body '+kind)
    await body.waitFor()
    const bounds=await page.locator('.pa-dialog[open]').boundingBox()
    assert(bounds.width>240&&bounds.height>60)
    assert.equal(Math.round(bounds.width)===page.viewportSize().width,kind==='page')
    if(kind==='page')assert.equal(Math.round(bounds.height),page.viewportSize().height)
    await body.click()
    await page.locator('.pa-dialog').waitFor({state:'detached'})
  }
  console.log('PASS external keyed page, drawer and preview')
  const startTime=await page.evaluate(()=>performance.timeOrigin)
  const toggle=async enabled=>page.evaluate(async enabled=>{
    const method='pluginManager/setPluginEnabled'
    const args={id:'include:telemono-space-fixture',enabled}
    const res=await fetch('/api/'+method,{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({type:'client-request',rpcId:crypto.randomUUID(),method,payload:{args}})})
    const {result}=await res.json()
    return result.ok||result.error?.code
  },enabled)
  await button('fixture-page').click()
  await button('Close body page').waitFor()
  assert.equal(await toggle(false),true)
  await page.locator('.pa-dialog').waitFor({state:'detached'})
  assert.equal(await button('fixture-page').count(),0)
  assert.equal(await toggle(true),true)
  await button('fixture-page').waitFor()
  assert.equal(await page.getByRole('button',{name:'fixture-page'}).count(),1)
  assert.equal(await page.getByText('收到后续消息。',{exact:true}).count(),1)
  assert.equal(await page.evaluate(()=>performance.timeOrigin),startTime)
  console.log('PASS unload while open and reload without duplication')
  assert.equal((await call('target')).ui,true)
  await button('工作区').click()
  await page.locator('html[data-personal-view="workbench"]:not([data-personal-switch])').waitFor()
  const remoteFolder=button('添加其他机器上的文件夹')
  if(await remoteFolder.count()){
    await remoteFolder.click()
  }else{
    await page.getByRole('button',{name:'新建会话'}).filter({hasText:'新会话'}).click()
    const pickerButton=page.locator('[data-environment] button').first()
    await pickerButton.waitFor()
    await page.getByText('预览版说明',{exact:true}).waitFor()
    await button('继续').click()
    await pickerButton.click()
  }
  await page.getByText('build-box',{exact:true}).first().waitFor()
  console.log('PASS native execution environment picker lists explicitly registered host')
}finally{await browser?.close();await service.close()}
const plain=await serve(root,source,true)
try{
  const status=await call('status')
  assert.equal(status.sessionId,id)
  assert.equal(status.web,false)
  await assert.rejects(call('ui-entry'))
  await assert.rejects(call('bundle-toggle',{name:'@local/dsh-personal-agent',enabled:false}))
  for(const enabled of [false,true]){
    const r=await call('bundle-toggle',{name:fixture,enabled})
    assert(['applied','restart-required'].includes(r.application),r.application)
    assert.equal((await call('bundles')).find(b=>b.name===fixture).enabled,enabled)
  }
  assert.equal((await call('status')).sessionId,id)
  console.log('PASS same profile returned to headless mode and toggled external bundle')
}finally{await plain.close()}
