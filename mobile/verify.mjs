import {gateway} from './gateway.mjs'
import {once} from 'node:events'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {createServer} from 'node:net'
export async function verify(config){
  const {chromium}=createRequire(join(config.dshSource,'apps/web/package.json'))('playwright')
  const temp=createServer().listen(0,'127.0.0.1')
  await once(temp,'listening')
  const port=temp.address().port
  await new Promise(resolve=>temp.close(resolve))
  const origin='http://127.0.0.1:'+port
  const {server,issue,list,revoke}=gateway(config,origin,'fixture')
  const sockets=new Set()
  server.prependListener('upgrade',(req,socket)=>{
    req.headers['tailscale-user-login']='fixture'
    sockets.add(socket)
    socket.once('close',()=>sockets.delete(socket))
  })
  server.prependListener('request',req=>{if(req.headers['service-worker']==='script')req.headers['tailscale-user-login']='fixture'})
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  const browser=await chromium.launch({channel:'msedge'})
  try{
    assert.equal((await fetch(origin)).status,403)
    const headers={'Tailscale-User-Login':'fixture'}
    assert.equal((await fetch(origin+'/api/personal/main',{headers})).status,401)
    assert.equal((await fetch(origin,{headers:{...headers,origin:'https://example.org'}})).status,403)
    const context=await browser.newContext({isMobile:true,hasTouch:true,viewport:{width:390,height:844},extraHTTPHeaders:headers})
    const page=await context.newPage()
    let frames=0
    page.on('websocket',ws=>ws.on('framereceived',()=>frames++))
    page.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),r.url().split('?')[0].split('/')[3]?.slice(0,14))})
    page.on('pageerror',e=>console.log(e.name))
    await page.goto(origin)
    const code=issue()
    assert.equal(await page.isChecked('input[type=checkbox]'),false)
    await page.screenshot({path:join(config.dshHome,'design-preview/pair.png'),animations:'disabled'})
    const initial=await page.evaluate(()=>performance.timeOrigin)
    await page.fill('[name=code]','123')
    await page.click('button')
    await page.getByText(/核对配对码/).waitFor()
    await page.fill('[name=code]',code==='aaaaaaaaaaaa'?'bbbbbbbbbbbb':'aaaaaaaaaaaa')
    await page.click('button')
    await page.getByText(/配对码有误/).waitFor()
    assert.equal(await page.evaluate(()=>performance.timeOrigin),initial)
    await page.emulateMedia({colorScheme:'dark',reducedMotion:'reduce'})
    await page.setViewportSize({width:320,height:560})
    await page.fill('[name=code]','')
    await page.screenshot({path:join(config.dshHome,'design-preview/pair-small.png')})
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.emulateMedia({colorScheme:'light',reducedMotion:'no-preference'})
    await page.setViewportSize({width:390,height:844})
    await page.check('input[type=checkbox]')
    await page.fill('input[name=code]',code.toUpperCase().match(/.{4}/g).join(' '))
    await page.click('button')
    await page.waitForSelector('.pa-presence[data-ready=true]',{state:'attached',timeout:24000})
    await page.waitForSelector('[data-chat-flow]')
    if(config.coreId){
      const scope=await page.locator('script[data-history-scope]').getAttribute('data-history-scope')
      assert.match(scope,/^[0-9a-f]{64}$/)
      const status=await page.evaluate(async()=> (await fetch('/ls/status')).json())
      assert.equal(status.archiveScope,scope)
      assert(!('coreId' in status))
    }
    console.log('first ready')
    const second=await browser.newContext({extraHTTPHeaders:headers,viewport:{width:1024,height:768},hasTouch:true})
    const tablet=await second.newPage()
    tablet.on('response',r=>{if(r.status()>=400||r.request().isNavigationRequest())console.log('Tablet',r.status(),new URL(r.url()).pathname.split('/')[1])})
    tablet.on('pageerror',e=>console.log('tablet error',e.name))
    await tablet.goto(origin)
    await tablet.fill('input[name=code]',issue())
    await tablet.click('button')
    await tablet.waitForSelector('[data-chat-flow]',{timeout:12000}).catch(async e=>{
      await tablet.screenshot({path:join(config.dshHome,'design-preview/tablet.png')})
      throw e
    })
    console.log('second ready')
    const mainId=p=>p.evaluate(async()=>{
      const r=await fetch('/api/personal/main',{method:'POST',signal:AbortSignal.timeout(6000),headers:{'Content-Type':'application/json'},body:JSON.stringify({type:'client-request',method:'personal/main',rpcId:crypto.randomUUID(),payload:{args:{}}})})
      return (await r.json()).result.value.sessionId
    })
    const id=await mainId(page)
    console.log('session response')
    assert(id && id===await mainId(tablet))
    if(config.expectedSession)assert.equal(id,config.expectedSession)
    assert.equal(list().length,2)
    const transcript=['紧接着问','收到后续消息。','再聊别的','换个话题继续。']
    if(config.handoff){
      await page.locator('[data-composer-input]').first().click()
      await page.keyboard.insertText(transcript[0])
      await page.getByRole('button',{name:'发送消息',exact:true}).click()
      await tablet.getByText(transcript[1],{exact:true}).first().waitFor({timeout:15000})
      await context.setOffline(true)
      await page.waitForSelector('#ls-offline')
      await config.handoff()
      await tablet.getByText(transcript[3],{exact:true}).first().waitFor({timeout:15000})
      await context.setOffline(false)
      await page.getByText(transcript[3],{exact:true}).first().waitFor({timeout:15000})
      for(const client of [page,tablet]){
        assert.equal(await mainId(client),id)
        for(const text of transcript)assert.equal(await client.locator('[data-chat-flow]').getByText(text,{exact:true}).count(),1)
      }
      console.log('PASS phone to Windows desktop and local reader to tablet, phone catches up once')
    }
    await context.setOffline(true)
    await page.waitForSelector('#ls-offline')
    const message='跨端断线恢复测试'
    await tablet.locator('[data-composer-input]').first().click({timeout:5000})
    await tablet.keyboard.insertText(message)
    await tablet.getByRole('button',{name:'发送消息',exact:true}).click({timeout:5000})
    await tablet.getByText('继续聊天的回复。',{exact:true}).first().waitFor({timeout:15000})
    await context.setOffline(false)
    await page.getByText(message,{exact:true}).first().waitFor({timeout:15000})
    await page.getByText('继续聊天的回复。',{exact:true}).first().waitFor({timeout:15000})
    assert.equal(await page.locator('[data-chat-flow-kind=user]').filter({hasText:message}).count(),1)
    console.log('PASS message sent on tablet while phone offline, caught up once')
    assert(revoke(list()[1].id))
    await tablet.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
    await tablet.getByText(/授权已失效/).waitFor({timeout:6000})
    assert.equal(await mainId(page),id)
    console.log('revoked')
    await second.close()
    console.log('PASS two clients, same session, selective revocation')
    assert.equal((await fetch(origin+'/ls/pair',{method:'POST',headers:{...headers,origin},body:'code='+code})).status,403)
    assert(await page.locator('link[rel=manifest]').count())
    for(const [width,height] of [[320,640],[844,390],[1024,768],[390,420],[390,844]]){
      await page.setViewportSize({width,height})
      await page.waitForTimeout(300)
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    }
    await page.screenshot({path:join(config.dshHome,'design-preview/mobile.png')})
    const stats=await page.evaluate(async()=>{
      const port=document.querySelector('[data-conversation-variant="main"] [data-conversation-scroll]')
      const end=port.scrollHeight-port.clientHeight
      const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
      const times=[]
      let last=await frame()
      for(let i=0;i<90;i++){
        port.scrollTop=end*(1-Math.sin(Math.PI*i/89))
        const now=await frame()
        times.push(now-last)
        last=now
      }
      return {distance:end,p95:Math.round(times.sort((a,b)=>a-b)[85]),over50:times.filter(t=>t>50).length}
    })
    assert(stats.distance>0)
    console.log('Headless scroll',stats)
    const editor=page.locator('[data-composer-input]').first()
    await editor.click({timeout:5000})
    await page.keyboard.insertText('未发送的草稿')
    assert(sockets.size>0)
    const before=frames
    const cut=Date.now()
    for(const socket of sockets)socket.destroy()
    for(let i=0;i<120 && (!sockets.size||frames===before);i++)await page.waitForTimeout(100)
    assert(sockets.size>0 && frames>before)
    await page.waitForSelector('.pa-presence[data-ready=true]',{state:'attached',timeout:12000})
    assert.equal(await mainId(page),id)
    assert((await editor.innerText()).includes('未发送的草稿'))
    console.log('PASS forced transport recovery (ms)',Date.now()-cut)
    assert(await page.evaluate(async()=>!!await navigator.serviceWorker.getRegistration('/')))
    await context.setOffline(true)
    await page.waitForSelector('#ls-offline')
    await page.setViewportSize({width:844,height:390})
    await page.waitForTimeout(500)
    assert((await editor.innerText()).includes('未发送的草稿'))
    await context.setOffline(false)
    await page.waitForSelector('#ls-offline',{state:'detached'})
    assert((await editor.innerText()).includes('未发送的草稿'))
    assert(frames>0)
    console.log('PASS live WebSocket, offline draft, rotation, service worker')
    await page.reload()
    await page.waitForSelector('[data-chat-flow]')
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
    let currentScope
    if(config.coreId){
      // Simulate the same origin serving a second Core with identical event keys.
      // The original tab stays open, with its own archive namespace.
      currentScope=await page.locator('script[data-history-scope]').getAttribute('data-history-scope')
      const other=await context.newPage()
      const js=await page.evaluate(async()=> (await fetch('/ls/mobile.js')).text())
      await other.route('**/fixture-reader',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:
        '<body><script data-history-scope="'+('f'.repeat(64))+'">'+js+'</script></body>'}))
      await other.route('**/ls/status',route=>route.fulfill({json:{id:'fixture',archiveScope:'f'.repeat(64)}}))
      await other.goto(origin+'/fixture-reader')
      await other.evaluate(sessionId=>{
        window.dispatchEvent(new CustomEvent('telemono:history',{detail:{sessionId,items:[
          {role:'user',seq:0,text:'第二台主机独立记录'}
        ]}}))
      },id)
      await other.waitForFunction(()=>new Promise(resolve=>{
        const open=indexedDB.open('telemono.history.v2')
        open.onsuccess=()=>{
          const db=open.result
          const read=db.transaction('sessions').objectStore('sessions').getAll()
          read.onsuccess=()=>resolve(read.result.some(s=>s.scope==='f'.repeat(64)))
          db.close()
        }
      }),null,{timeout:5000})
      await other.waitForFunction(()=>pending===null,null,{timeout:8000})
      assert.equal(await other.evaluate(()=>changed),false)
      await other.route('**/ls/status',route=>route.fulfill({json:{id:'fixture',archiveScope:currentScope}}))
      await other.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
      await other.getByText(/主机已更换/).waitFor({timeout:5000})
      await other.evaluate(sessionId=>new Promise((resolve,reject)=>{
        window.dispatchEvent(new CustomEvent('telemono:history',{detail:{sessionId,items:[
          {role:'user',seq:0,text:'不应错误归档'}
        ]}}))
        const open=indexedDB.open('telemono.history.v2')
        open.onsuccess=()=>{
          const db=open.result
          const tx=db.transaction(['sessions','messages'],'readwrite')
          tx.objectStore('sessions').put({sessionId,updated:1})
          tx.objectStore('messages').put({sessionId,role:'user',seq:0,text:'升级前记录'})
          tx.oncomplete=()=>resolve()
          tx.onabort=reject
          db.close()
        }
        open.onerror=reject
      }),id)
      await other.close()
    }
    await context.setOffline(true)
    await page.reload()
    await page.getByText('暂时连不上Telemono').waitFor({timeout:5000})
    await page.locator('main p').first().waitFor({timeout:5000})
    if(currentScope){
      const select=page.getByRole('combobox',{name:'选择本机会话'})
      await select.selectOption(id)
      await page.getByText('我  升级前记录',{exact:true}).waitFor({timeout:5000})
      assert.equal(await page.locator('main p').count(),1)
      await select.selectOption(JSON.stringify(['f'.repeat(64),id]))
      await page.getByText('我  第二台主机独立记录',{exact:true}).waitFor({timeout:5000})
      assert.equal(await page.locator('main p').count(),1)
      await select.selectOption(JSON.stringify([currentScope,id]))
      await page.locator('main p').filter({hasText:message}).waitFor({timeout:5000})
      assert.equal(await page.locator('main p').filter({hasText:'第二台主机独立记录'}).count(),0)
      console.log('PASS mobile archive separates two hosts with the same origin and session')
    }
    assert.equal(await page.locator('main p').filter({hasText:message}).count(),1)
    assert(await page.locator('main p').count()>12)
    if(config.handoff)for(const text of transcript)assert.equal(await page.locator('main p').filter({hasText:text}).count(),1)
    assert(!(await page.locator('main').innerText()).includes('未发送的草稿'))
    await page.getByRole('button',{name:'删除并关闭离线记录'}).click()
    await page.waitForFunction(async()=>!(await indexedDB.databases()).some(db=>db.name==='telemono.history.v2'))
    await page.reload()
    await page.getByText('暂时连不上Telemono').waitFor({timeout:5000})
    assert.equal(await page.locator('main p').count(),0)
    await context.setOffline(false)
    await page.click('a')
    await page.waitForSelector('[data-chat-flow]')
    console.log('PASS pairing, access control, chat, layout, network banner, reload')
  }finally{await browser.close();server.closeAllConnections();server.close()}
}






