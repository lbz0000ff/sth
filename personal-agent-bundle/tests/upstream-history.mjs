// Run against an unbuilt DSH checkout. Use its actual event window and
// subscriber dispatcher, without loading the Web app, a profile or credentials.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {stripTypeScriptTypes} from 'node:module'
import {resolve} from 'node:path'
import test from 'node:test'
import {observeHistory} from '../archive-client.mjs'

const source=resolve(process.env.TELEMONO_DSH||resolve(import.meta.dirname,'../../deepseek-harness'))
async function upstreamSource(){
  const load=file=>readFile(resolve(source,'packages',file),'utf8')
  const store=await load('client/store/src/client/index.ts')
  const events=await load('api/session-controller/src/client/contract/events.ts')
  // Only inline the one runtime import. A new dependency should fail here
  // so the test cannot accidentally replace a changed API with a mock.
  const notify=store.match(/^export function notifySubscribers\b[^]*?^}/m)?.[0]
  assert.ok(notify,'DSH store dispatcher changed, review history adapter')
  const js=stripTypeScriptTypes(events)
  const body=js.replace(/^import\s*\{\s*notifySubscribers\s*,?\s*\}\s*from\s*['"]@deepseek-ai\/dsh-client-store['"];?/m,()=>stripTypeScriptTypes(notify))
  assert.notEqual(body,js,'DSH event source imports changed, review history adapter')
  const module=await import('data:text/javascript;base64,'+Buffer.from(body).toString('base64'))
  return module.MutableSessionEventSource
}

function user(seq){
  return {type:'event',event:{type:'user/message',seq,time:1000+seq,
    data:{source:{kind:'user'},content:[{type:'text',text:'message '+seq}]}}}
}

test('DSH event window archives older pages, settled replies and a rebound session',async()=>{
  const Source=await upstreamSource()
  let eventSource=new Source()
  eventSource.replace([user(145)],true)
  const listeners=new Set()
  const sessions={
    list:{
      subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
      getSnapshot:()=>({byId:{main:{},unopened:{}}}),
    },
    binding:id=>id==='main'?{eventSource}:undefined,
  }
  const pages=[]
  const stop=observeHistory(sessions,page=>pages.push(page))
  eventSource.prepend(Array.from({length:130},(_,i)=>user(i)),false)
  eventSource.append(user(146))
  eventSource.append({type:'transient',event:{type:'assistant/live-chunk',seq:146.1,data:{attemptId:'a'}}})
  eventSource.settleAssistant('a',{type:'event',event:{type:'assistant/message',seq:147,time:1147,
    data:{message:{content:[{type:'reasoning',text:'private'},{type:'text',text:'answer'}]}}}})
  eventSource.settleAssistant('b')
  const old=eventSource
  eventSource=new Source()
  for(const listener of listeners)listener()
  old.append(user(999))
  eventSource.replace([user(148)],false)
  stop()
  eventSource.append(user(1000))
  assert.equal(listeners.size,0)
  assert.ok(pages.every(page=>page.sessionId==='main'))
  assert.deepEqual(pages.map(page=>page.items.length),[1,128,2,1,1,1])
  const items=pages.flatMap(page=>page.items)
  assert.deepEqual(items.map(row=>row.seq),[145,...Array.from({length:130},(_,i)=>i),146,147,148])
  assert.deepEqual(items.at(-2),{seq:147,time:1147,role:'assistant',text:'answer'})
  assert.deepEqual(items.at(-1),{seq:148,time:1148,role:'user',text:'message 148'})
})
