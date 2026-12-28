import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {sessionLink,coreIdentity} from './client.mjs'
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

test('reconnection cannot switch identity or downgrade after the first handshake',{timeout:6000},async()=>{
  const original=randomUUID()
  assert.equal(coreIdentity(undefined),null)
  assert.throws(()=>coreIdentity('invalid'))
  const seen=[],ids=[original,randomUUID(),undefined]
  let attempts=0,lostCount=0
  const done=Promise.withResolvers()
  const link=sessionLink((type,data)=>{
    if(type==='page')seen.push(data)
    if(type==='offline'&&++lostCount===3)done.resolve()
  },(receive,lost)=>{
    const coreId=ids[attempts++]
    return {close(){},send({method,id}){
      const result=method==='hello'?{version:1,backend:'telemono-core',coreId,sessionId:'same',reset:true,page:{seq:2,start:0,items:[]}}:{ok:true}
      queueMicrotask(()=>receive({jsonrpc:'2.0',id,result}))
      if(method==='ping')setImmediate(lost)
    }}
  })
  try{
    await done.promise
    assert.equal(seen.length,1)
    assert.throws(()=>link.call('prompt'))
  }finally{link.close()}
})
