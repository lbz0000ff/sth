import test from 'node:test'
import assert from 'node:assert/strict'
import {observeHistory} from '../archive-client.mjs'

test('archive initial, prepend, settlement and a second retained session, excluding tool and transient events',()=>{
  const row=(seq,text)=>({type:'event',event:{seq,type:'user/message',data:{source:{kind:'user'},content:[{type:'text',text}]}}})
  let list,notify,stopped=false
  const old=row(1,'旧消息'.repeat(4000))
  let state={revision:1,entries:[row(7,'来自另一终端')]}
  const eventSource={subscribe(fn){notify=fn;return ()=>{stopped=true}},getSnapshot:()=>state}
  const sessions={list:{subscribe(fn){list=fn;return ()=>{}},getSnapshot:()=>({byId:{a:{},b:{}}})},binding:id=>id==='a'?{eventSource}:null}
  const pages=[]
  const stop=observeHistory(sessions,p=>pages.push(p))
  state={revision:2,change:{kind:'prepend',entries:[old,{type:'transient'},{type:'event',event:{type:'tool/result'}}]}}
  notify()
  state={revision:3,change:{kind:'settle-assistant',entry:{type:'event',event:{type:'assistant/message',seq:8,data:{message:{content:[{type:'thinking',text:'private'},{type:'text',text:'答复'}]}}}}}}
  notify()
  sessions.binding=id=>id==='b'?{eventSource:{...eventSource,getSnapshot:()=>({revision:0,entries:[row(1,'其他会话')]})}}:null
  list()
  stop()
  assert(stopped)
  assert.deepEqual(pages.map(p=>[p.sessionId,p.items[0].text]),[['a','来自另一终端'],['a','旧消息'.repeat(4000)],['a','答复'],['b','其他会话']])
})
