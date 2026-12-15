import assert from 'node:assert/strict'
import test from 'node:test'
import {manageSchedule} from '../schedules.mjs'

function context() {
  const row={id:'mine',target:{kind:'session',sessionId:'main'},updatedAt:'v2',title:'check',prompt:'private'}
  const calls=[]
  const api={
    catalog:async()=>[row,{...row,id:'other'},{...row,id:'redirected',target:{kind:'session',sessionId:'elsewhere'}}],
    view:async({id})=>(await api.catalog()).find(r=>r.id===id)??{id,code:'schedule_not_found'},
    create:async req=>{calls.push(req);return {...row,id:'created'}},
    edit:async req=>{calls.push(req);return req.action==='delete'?{id:req.id,deleted:true}:row},
  }
  const ctx={sessionId:'main',owned:['mine','redirected'],api,save:async ids=>{ctx.owned=ids}}
  return {ctx,calls,run:(name,args={})=>manageSchedule(ctx,'schedule_'+name,args)}
}
test('a matching target alone or an owned ID alone does not grant access',async()=>{
  const {run,calls}=context()
  assert.deepEqual((await run('list')).map(t=>t.id),['mine'])
  for(const id of ['redirected','other','missing']){
    await assert.rejects(run('view',{id}),/not found/)
    await assert.rejects(run('edit',{id,action:'delete',expectedUpdatedAt:'v2'}),/not found/)
  }
  assert.equal(calls.length,0)
})
test('new schedules have fixed targets and unambiguous timing',async()=>{
  const {run,ctx,calls}=context()
  const base={title:'test',prompt:'remind',target:{kind:'new'}}
  for(const fields of [{},{after_seconds:0},{after_seconds:1.5},{after_seconds:60,daily:'08:00'},{daily:'24:12',time_zone:'UTC'},{at:'2090-12-12T09:00:00'}]){
    await assert.rejects(run('create',{...base,...fields}))
  }
  await run('create',{...base,after_seconds:10800})
  assert.equal(calls.length,1)
  assert.deepEqual(calls[0].target,{kind:'session',sessionId:'main'})
  assert.deepEqual(calls[0].timing,{kind:'after',after_seconds:10800})
  assert(ctx.owned.includes('created'))
})
test('reject stale writes and prevent retargeting; deletion updates ownership',async()=>{
  const {run,ctx,calls}=context()
  const args={id:'mine',action:'delete',expectedUpdatedAt:'v2'}
  await assert.rejects(run('edit',{...args,expectedUpdatedAt:'v1'}),/changed/)
  await assert.rejects(run('edit',{...args,title:'unexpected'}))
  await run('edit',{...args,action:'update',prompt:'revised',target:{kind:'new'}})
  assert.deepEqual(calls[0].patch,{prompt:'revised'})
  assert.equal(calls[0].expectedUpdatedAt,'v2')
  await run('edit',args)
  assert(!ctx.owned.includes('mine'))
})
test('roll back a new schedule if ownership cannot be recorded',async()=>{
  const {run,ctx,calls}=context()
  ctx.save=async()=>{throw Error('disk full')}
  await assert.rejects(run('create',{title:'test',prompt:'a',after_seconds:180}),/disk full/)
  assert.deepEqual(calls[1],{id:'created',action:'delete',expectedUpdatedAt:'v2'})
})
