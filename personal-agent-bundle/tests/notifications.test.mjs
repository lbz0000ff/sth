import test from 'node:test'
import assert from 'node:assert/strict'
import {createTaskAlerts} from '../notifications.mjs'

function environment() {
  let preference = ''
  const messages=[]
  class Notification {
    static permission = 'default'
    static async requestPermission(){ return this.permission='granted' }
    constructor(title,options){ messages.push(this);this.title=title;this.options=options }
    close(){this.closed=true}
  }
  return {Notification, messages, isSecureContext:true, document:{visibilityState:'hidden'},focus(){},
    localStorage:{getItem:()=>preference,setItem:(_,value)=>preference=value,removeItem:()=>preference=''}}
}
const task=id=>({id,unread:true,label:'private title',result:'private result'})
test('alerts are opt-in, private and never replay existing unread rows',async()=>{
  const browser=environment()
  let opened=0
  const alerts=createTaskAlerts(browser,()=>opened++)
  alerts.sync([task(1)])
  alerts.sync([task(2)])
  assert.equal(browser.Notification.permission,'default')
  assert.equal(browser.messages.length,0)
  assert.equal(await alerts.toggle(),'on')
  alerts.sync([task(2)])
  assert.equal(browser.messages.length,0)
  alerts.sync([task(2),task(3)])
  alerts.sync([task(3),task(2)])
  assert.equal(browser.messages.length,1)
  assert(!JSON.stringify(browser.messages).includes('private'))
  browser.messages[0].onclick()
  assert.equal(opened,1)
  assert.equal(browser.messages[0].closed,true)
  browser.document.visibilityState='visible'
  alerts.sync([task(4)])
  assert.equal(browser.messages.length,1)
  browser.document.visibilityState='hidden'
  alerts.sync([task(5)])
  alerts.sync([])
  assert.equal(browser.messages[1].closed,true)
  assert.equal(await alerts.toggle(),'off')
})
test('unsupported and denied notification permissions leave chat usable',async()=>{
  const browser=environment()
  browser.Notification.permission='denied'
  assert.equal(await createTaskAlerts(browser,()=>{}).toggle(),'denied')
  delete browser.Notification
  const alerts=createTaskAlerts(browser,()=>{})
  assert.equal(await alerts.toggle(),'unavailable')
  alerts.sync([])
  alerts.sync([task(1)])
  assert.equal(browser.messages.length,0)
})

test('reading the notified task on another device dismisses it while older unread tasks remain',async()=>{
  const browser=environment()
  const alerts=createTaskAlerts(browser,()=>{})
  await alerts.toggle()
  alerts.sync([task(1)])
  alerts.sync([task(1),task(2)])
  alerts.sync([task(1)])
  assert.equal(browser.messages.length,1)
  assert.equal(browser.messages[0].closed,true)
})
