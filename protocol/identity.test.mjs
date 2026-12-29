import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {sessionLink,coreIdentity,retryDelay} from './client.mjs'
import {gateway} from '../mobile/gateway.mjs'

test('desktop gateway only supplies Core identity on the authenticated route',async()=>{
  const coreId=randomUUID(),login=randomUUID()
  const {server}=gateway({web:{host:'127.0.0.1',port:1},coreId},'http://127.0.0.1:14381',login,{desktop:true})
  server.prependListener('request',req=>{req.headers.host='127.0.0.1:14381'})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  try{
    const url='http://127.0.0.1:'+server.address().port+'/ls/status'
    assert.equal((await fetch(url)).status,403)
    const response=await fetch(url,{headers:{'Tailscale-User-Login':login}})
    assert.deepEqual(await response.json(),{id:'desktop',coreId})
  }finally{server.closeAllConnections();server.close()}
})

for(const replacement of [randomUUID(),undefined,'invalid','rejected']){
test('stop reconnecting after identity change: '+(replacement===undefined?'downgrade':replacement.length===36?'changed':replacement),{timeout:6000},async()=>{
  const original=randomUUID()
  assert.equal(coreIdentity(undefined),null)
  assert.throws(()=>coreIdentity('invalid'))
  const seen=[],ids=[original,replacement]
  let attempts=0,lostCount=0
  const done=Promise.withResolvers()
  const link=sessionLink((type,data)=>{
    if(type==='page')seen.push(data)
    if(type==='offline'&&++lostCount===2)done.resolve(data)
  },(receive,lost)=>{
    const coreId=ids[attempts++]
    return {close(){},send({method,id}){
      if(coreId==='rejected')return queueMicrotask(()=>receive({jsonrpc:'2.0',id,error:{code:-32001}}))
      const result=method==='hello'?{version:1,backend:'telemono-core',coreId,sessionId:'same',reset:true,page:{seq:2,start:0,items:[]}}:{ok:true}
      queueMicrotask(()=>receive({jsonrpc:'2.0',id,result}))
      if(method==='ping')setImmediate(lost)
    }}
  })
  try{
    assert.equal(await done.promise,'identity')
    assert.equal(attempts,2)
    assert.equal(seen.length,1)
    assert.throws(()=>link.call('prompt'))
  }finally{link.close()}
})
}

test('backoff is bounded and explicit security failures do not retry',()=>{
  for(const reason of ['identity','auth','certificate','manual','incompatible','unknown'])
    assert.equal(retryDelay(reason,0,0),null)
  assert.equal(retryDelay('timeout',0,0),250)
  assert.equal(retryDelay('transport',1,0.333),666)
  assert.equal(retryDelay('transport',5,1),16000)
  assert.equal(retryDelay('transport',6,1),30000)
  assert.equal(retryDelay('transport',Number.MAX_SAFE_INTEGER,0),15000)
  for(const invalid of [-1,NaN,Infinity,'0',null]){
    assert.equal(retryDelay('transport',invalid,1),null)
    assert.equal(retryDelay('transport',0,invalid),null)
  }
})
