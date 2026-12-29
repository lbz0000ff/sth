import test from 'node:test'
import assert from 'node:assert/strict'
import {archive,checkedHistory,repairArchive} from './archive.mjs'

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
