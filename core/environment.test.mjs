import {serve,request} from './local.mjs'
import {sourcePath} from './adapter.mjs'
import {mkdtemp,mkdir,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
const root=await mkdtemp(join(tmpdir(),'telemono-env-'))
const cwd=join(root,'other')
await mkdir(cwd)
await writeFile(join(cwd,'marker.txt'),'MARKER_REMOTE')
const call=(m,p)=>request(root,m,p)
async function check(expected){
  const {seq}=await call('status')
  await call('prompt',{text:'CHECK_ROUTED_READ'})
  for(let i=0;i<120;i++){
    await wait(100)
    const h=await call('history',{after:seq})
    if(!h.turns.length)continue
    assert.equal(h.items.findLast(x=>x.role==='assistant')?.text,expected)
    return
  }
  throw Error('Read timed out')
}
let service=await serve(root,sourcePath(),true,undefined,['fixture-local'])
try{
  await writeFile(join(root,'workspace','marker.txt'),'MARKER_LOCAL')
  const host='fixture-local'
  assert.equal((await call('target')).selected,null)
  await assert.rejects(call('target',{host:'missing',cwd}))
  await assert.rejects(call('target',{host,cwd:join(cwd,'absent')}))
  assert.equal((await call('target',{host,cwd})).selected.host,host)
  await check('MARKER_REMOTE')
  console.log('PASS tool read selected directory')
  await service.close()
  service=await serve(root,sourcePath(),true)
  assert.equal((await call('target')).selected.host,host)
  await check('NO_MARKER')
  await call('target',{local:true})
  await check('MARKER_LOCAL')
  console.log('PASS missing target never fell through, explicit local restored original directory')
}finally{await service.close()}
