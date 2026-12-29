import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import test from 'node:test'
const requireWeb=createRequire(resolve(process.env.TELEMONO_DSH||'deepseek-harness','apps/web/package.json'))
const {chromium}=requireWeb('playwright')
test('offline records and compact chat retain the reader position during prepend',async t=>{
  const browser=await chromium.launch({channel:'msedge',headless:true})
  t.after(()=>browser.close())
  for(const name of ['settings','core']){
    const page=await browser.newPage({viewport:{width:900,height:680}})
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    await page.addInitScript(()=>{
      const rows=n=>Array.from({length:40},(_,i)=>({role:'user',text:'Example '+(n+i),seq:n+i}))
      window.settings={call:async method=>{
        if(method==='read')return {testing:true,local:true,host:'local'}
        if(method==='sessions')return [{host:'A',session:'S',count:80,updated:0}]
        if(method==='messages')return window.first?{items:rows(0)}:(window.first=true,{before:40,items:rows(40)})
      }}
      window.p8443={listen(fn){fn('page',{reset:true,start:40,sessionId:'S',turns:[],items:rows(40)})},
        call:async()=>({sessionId:'S',start:0,items:rows(0)})}
    })
    await page.goto(pathToFileURL(resolve('desktop',name+'.html')).href)
    const local=name==='settings'
    if(local)await page.click('#library')
    const list=local?'#rows':'#feed'
    await page.waitForSelector(list+' > :nth-child(40)')
    const drift=await page.evaluate(async({local,list})=>{
      const box=document.querySelector(local?'#records':'#scroll')
      box.scrollTop=217
      const row=document.querySelector(list).children[4]
      const top=row.getBoundingClientRect().top
      await document.querySelector(local?'#earlier':'#older').onclick()
      await new Promise(requestAnimationFrame)
      return Math.abs(row.getBoundingClientRect().top-top)
    },{local,list})
    assert.deepEqual(errors,[])
    assert.equal(await page.locator(list+' > *').count(),80)
    assert.ok(drift<3,name+' drift '+drift)
    await page.close()
  }
})
