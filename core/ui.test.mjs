import {serve,request} from './local.mjs'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const source=resolve('deepseek-harness')
const {chromium}=createRequire(join(source,'apps/web/package.json'))('playwright')
const root=await mkdtemp(join(tmpdir(),'telemono-web-'))
const socket=createServer().listen(0,'127.0.0.1')
await once(socket,'listening')
const port=socket.address().port
await new Promise(r=>socket.close(r))
const service=await serve(root,source,true,port)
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
}finally{await browser?.close();await service.close()}
const plain=await serve(root,source,true)
try{
  const status=await call('status')
  assert.equal(status.sessionId,id)
  assert.equal(status.web,false)
  await assert.rejects(call('ui-entry'))
  console.log('PASS same profile returned to headless mode')
}finally{await plain.close()}
