import {test} from 'node:test'
import assert from 'node:assert/strict'
import {target} from './exec-host.mjs'

function fixture(platform='linux'){
  const session={},agent={session}
  const state={current:{kind:'local'},allowed:[{kind:'local'}],registered:true,busy:false,probes:0,writes:[]}
  const registry={
    handle:id=>id,
    list:()=>state.registered?[{handle:'pi',displayName:'My machine'}]:[],
    get(id){if(!this.list().some(row=>row.handle===id))throw Error('Unknown host')},
    capabilities:async()=>{state.probes++;return {platform}}
  }
  const policy={
    localAlias:'local',allowedHosts:()=>state.allowed,currentHost:()=>state.current,
    setAllowedHosts(s,hosts){
      assert.equal(s,session)
      assert.equal(hosts.length,1)
      state.allowed=hosts
      state.writes.push('allow')
    },
    async setCurrentHost(a,next,signal){
      assert.equal(a,agent)
      signal.throwIfAborted()
      assert.equal(state.allowed[0].id,next.id)
      if(state.reject)throw Error('Selection denied')
      state.current=next
      state.writes.push('select')
    }
  }
  const agents={turnBoundaryOf:()=>({openTurnStartSeq:state.busy?0:null})}
  const services={execHosts:registry,execHostPolicy:policy,execHostOption:{},agents}
  const c={get:name=>new Proxy(services[name],{
    get(value,key){return key===Symbol.for('cordis.original')?value:value[key]}
  })}
  const files={
    resolve:async path=>path,
    stat:async path=>path.endsWith('/missing')?undefined:{type:path.endsWith('/file')?'file':'directory'},
    processPath:path=>path.replace('/link','/canonical')
  }
  const call=params=>target(c,session,agent,params,async()=>files)
  return {state,call,files,services}
}
const remote={host:'pi',cwd:'/link'}

test('status stays offline, only one host granted, disappeared host never falls back',async()=>{
  const {call,state}=fixture()
  const info=await call()
  assert.equal(info.selected,null)
  assert.equal(info.ui,true)
  assert.deepEqual(info.hosts.map(x=>x.local),[true,false])
  assert.equal(state.probes,0)
  const {selected}=await call(remote)
  assert.deepEqual(selected,{host:'pi',cwd:'/canonical'})
  assert.deepEqual(state.writes,['allow','select'])
  state.registered=false
  assert.deepEqual((await call()).selected,selected)
  assert.equal(state.probes,1)
  assert.equal((await call({local:true})).selected,null)
  assert.deepEqual(state.allowed,[{kind:'local'}])
})

test('invalid, missing, ambiguous, offline and busy targets cannot change grants',async()=>{
  const {call,state,files}=fixture()
  for(const input of [{...remote,local:true},{...remote,host:'local'},{...remote,host:'missing'}]){
    await assert.rejects(call(input))
  }
  state.busy=true
  await assert.rejects(call(remote),/busy/)
  assert.equal(state.probes,0)
  state.busy=false
  for(const cwd of ['relative','/missing','/file','/bad\0path','C:/windows'])await assert.rejects(call({...remote,cwd}))
  files.stat=async()=>{throw Error('Offline')}
  await assert.rejects(call(remote),/Offline/)
  files.stat=async()=>{state.busy=true;return {type:'directory'}}
  await assert.rejects(call(remote),/busy/)
  assert.deepEqual(state.writes,[])
})

test('Windows paths are checked for the target platform, not the Core platform',async()=>{
  const {call}=fixture('win32')
  for(const cwd of ['/root','D:relative'])await assert.rejects(call({...remote,cwd}))
  assert.deepEqual((await call({...remote,cwd:'D:/Code'})).selected,{host:'pi',cwd:'D:/Code'})
})

test('a failed cross-host commit stays denied until reselected, no automatic local rollback',async()=>{
  const {call,state}=fixture()
  state.reject=true
  await assert.rejects(call(remote),/denied/)
  assert.deepEqual(state.writes,['allow'])
  await assert.rejects(call(),/not authorized/)
  state.reject=false
  await call(remote)
  state.reject=true
  await assert.rejects(call({...remote,cwd:'/other'}),/denied/)
  assert.equal(state.allowed[0].cwd,'/canonical')
  assert.equal((await call()).selected.cwd,'/canonical')
})

test('concurrent changes and revoked registration during validation fail closed',async()=>{
  const {call,state,files}=fixture()
  files.stat=async()=>{state.registered=false;return {type:'directory'}}
  const first=call(remote)
  await assert.rejects(call({local:true}),/in progress/)
  await assert.rejects(first,/Unknown host/)
  assert.deepEqual(state.writes,[])
})

test('fresh Cordis proxies are accepted but an actual policy replacement interrupts selection',async()=>{
  const {call,state,files,services}=fixture()
  files.stat=async()=>{
    services.execHostPolicy={...services.execHostPolicy}
    return {type:'directory'}
  }
  await assert.rejects(call(remote),/routing changed/)
  assert.deepEqual(state.writes,[])
})
