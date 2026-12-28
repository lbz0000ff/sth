import test from 'node:test'
import {candidate} from '../core/adapter.mjs'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,readFile,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {inspect} from './inspect.mjs'
import {dataRoot} from '../core/local.mjs'
import {prepare} from '../core/boot.mjs'
import {client} from '../protocol/client.mjs'

const home=await mkdtemp(join(tmpdir(),'telemono-test-'))
test('real Web bundle remains a host candidate with a separate client requirement',async()=>{
  const p=await inspect('personal-agent-bundle/package.json')
  assert.equal(p.ui,'requires-dsh-web')
  assert.equal(p.hostStatus,'review')
})
test('DSH platform and device capabilities are independent, malformed metadata fails closed',async()=>{
  const f=join(home,'package.json')
  const pkg={name:'demo',dsh:{bundle:{platforms:['win32']}},dshGo:{v:1},
    telemono:{version:1,devices:['win32'],capabilities:['files.read']}}
  const check=async()=>{await writeFile(f,JSON.stringify(pkg));return inspect(f)}
  const result=await check()
  assert.equal(result.hostStatus,'unsupported')
  assert.equal(result.deviceStatus,'executor-required')
  assert.equal(result.dshGo,true)
  assert.equal((await inspect(f,'win32','android')).deviceStatus,'unsupported')
  pkg.telemono.version=2
  pkg.dsh.bundle.platforms=[]
  const bad=await check()
  assert.equal(bad.deviceStatus,'invalid')
  assert.deepEqual(bad.requested,[])
  assert.equal(bad.hostStatus,'invalid')
})
test('existing profile survives bootstrap with custom plugin inventory intact',async()=>{
  assert.equal(dataRoot({},home),join(home,'.telemono'))
  const old=join(home,'.project8443')
  const profile=join(old,'home/profiles/project8443')
  await mkdir(profile,{recursive:true})
  assert.equal(dataRoot({},home),old)
  assert.equal(dataRoot({TELEMONO_HOME:home,PROJECT8443_HOME:old},home),home)
  const path=join(profile,'package.json')
  const raw=JSON.stringify({dependencies:{extra:'1'},dsh:{profile:{bundles:['extra','@local/dsh-personal-agent']}}})
  await writeFile(path,raw)
  const source=resolve(process.env.TELEMONO_DSH||'deepseek-harness')
  const {version}=JSON.parse(await readFile(join(source,'apps/cli/package.json'),'utf8'))
  if(version===candidate){
    await assert.rejects(prepare(old,source,true),/fresh isolated profile/)
    const fresh=join(home,'fresh')
    const info=await prepare(fresh,source,true)
    const current=join(fresh,'home/profiles',info.profileName,'package.json')
    await writeFile(current,raw)
    await prepare(fresh,source,true)
    assert.equal(await readFile(current,'utf8'),raw)
  }else{
    const info=await prepare(old,source)
    assert.equal(info.profileName,'project8443')
  }
  assert.equal(await readFile(path,'utf8'),raw)
})
test('accept old and new v1 servers only',async()=>{
  for(const backend of ['project8443-core','telemono-core','other']){
    const rpc=client(({id})=>rpc.receive({jsonrpc:'2.0',id,result:{backend,version:1,sessionId:'a'}}))
    if(backend==='other')await assert.rejects(rpc.hello())
    else assert.equal((await rpc.hello()).backend,backend)
    rpc.close()
  }
})
