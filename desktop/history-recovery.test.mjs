import test from 'node:test'
import assert from 'node:assert/strict'
import {archive,checkedHistory,repairArchive} from './archive.mjs'
import {sessionLink} from '../protocol/client.mjs'

const request={host:'A',session:'S',generation:3,cursor:4}
const page={start:4,seq:7,items:[{seq:5,role:'user',text:'hello'}]}
test('late pages cannot cross an offline retry, A-B-A switch, session change or shutdown',async()=>{
  for(const next of [null,{host:'B'},{session:'T'},{generation:5}]){
    let active=request
    const pending=checkedHistory(request,()=>active,async()=>page)
    active=next&&{...request,...next}
    await assert.rejects(pending,/Stale/)
  }
  const result=await checkedHistory(request,()=>request,async cursor=>{
    assert.equal(cursor,4)
    return page
  })
  assert.equal(result.sessionId,'S')
})

test('manual and automatic catch-up reject misattributed, malformed and stalled pages',async()=>{
  const db={ranges:()=>[{lo:0,hi:4},{lo:7,hi:8}],save:()=>assert.fail('unexpected write')}
  for(const patch of [{host:'B'},{sessionId:'T'},{start:5},{seq:4},{seq:3},{seq:'7'},
    {seq:2**53},{items:null},{items:[{seq:7}]},{items:[{seq:3}]}]){
    const fetch=async()=>({...page,...patch})
    await assert.rejects(checkedHistory(request,()=>request,fetch),/discontinuity/)
    await assert.rejects(repairArchive(db,'A','S',fetch,()=>true),/discontinuity/)
  }
  let live=true
  await repairArchive(db,'A','S',async()=>{live=false;return page},()=>live)
})

test('a late transport callback cannot satisfy a new history request after reconnect',{timeout:4000},async t=>{
  const connections=[]
  let online=Promise.withResolvers(),generation=0
  const link=sessionLink(type=>{
    if(type==='offline')generation++
    if(type==='online')online.resolve()
  },(receive,lost)=>{
    const transport={lost,close(){},send({method,id}){
      const reply=result=>receive({jsonrpc:'2.0',id,result})
      if(method==='history'){transport.reply=reply;return}
      queueMicrotask(()=>reply(method==='hello'?{backend:'telemono-core',version:1,
        sessionId:'S',reset:true,page}:{ok:true}))
    }}
    connections.push(transport)
    return transport
  })
  t.after(()=>link.close())
  await online.promise
  const active=()=>({...request,generation})
  const load=()=>checkedHistory(active(),active,after=>link.call('history',{after}))
  const old=load()
  online=Promise.withResolvers()
  connections[0].lost()
  await assert.rejects(old,/disconnected/)
  await online.promise
  const fresh=load()
  connections[0].reply({...page,seq:99})
  connections[1].reply(page)
  assert.equal((await fresh).seq,7)
})

test('offline search normalizes all words, paginates, and isolates hosts and sessions',async t=>{
  const db=archive(':memory:',{encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()})
  t.after(()=>db.close())
  const items=Array.from({length:73},(_,seq)=>({seq,role:'assistant',text:'Ａlpha '+seq+' Beta'}))
  for(const [host,sessionId] of [['A','S'],['A','T'],['B','S']])
    db.save(host,{sessionId,items:items.map(r=>({...r,text:r.text+host+sessionId}))})
  db.save('A',{sessionId:'S',items})
  const read=(query,before)=>db.read({host:'A',session:'S',query,before})
  const first=await read('ＢＥＴＡ  alpha')
  const second=await read('alpha beta',first.before)
  assert.equal(first.items.length,50)
  const all=[...second.items,...first.items]
  assert.deepEqual(all.map(x=>x.seq),items.map(x=>x.seq))
  assert(all.every(x=>x.text.endsWith('AS')))
  assert.equal((await read('  ')).items.length,50)
  assert.equal((await read('beta gamma')).items.length,0)
  assert.equal((await read('lph')).items.length,50)
})
