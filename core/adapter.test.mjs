import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readdir,mkdir,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {prepare} from './boot.mjs'
import {compatibility,sourcePath,executionLayout,runtimePackages,candidate} from './adapter.mjs'

test('detect renamed execution policy even before build and require UI only for desktop',async()=>{
  const root=await mkdtemp(join(tmpdir(),'telemono-policy-'))
  const dir=join(root,'packages/experimental/exec-host-policy')
  await mkdir(join(dir,'lib'),{recursive:true})
  await writeFile(join(dir,'package.json'),JSON.stringify({name:'@deepseek-ai/dsh-exec-host-policy'}))
  assert.deepEqual(await executionLayout(root,false),{policy:'execHostPolicy',missing:['exec-host','exec-host-ssh','exec-host-policy']})
  await writeFile(join(dir,'lib/index.js'),'')
  assert.deepEqual((await executionLayout(root,true)).missing,['exec-host','exec-host-ssh','client-ui-exec-host'])
})

test('reject an absent DSH build before creating profile files',async()=>{
  const root=await mkdtemp(join(tmpdir(),'telemono-compat-'))
  await assert.rejects(prepare(root,root),/version mismatch/)
  assert.deepEqual(await readdir(root),[])
})
test('current CLI dependencies satisfy the adapter',async()=>{
  assert.deepEqual((await compatibility(sourcePath(),false,[],true)).issues,[])
})

test('candidate runs only in isolated fixtures and refuses a legacy profile before writes',async()=>{
  const source=await mkdtemp(join(tmpdir(),'telemono-source-'))
  const root=await mkdtemp(join(tmpdir(),'telemono-legacy-'))
  const profile=join(root,'home/profiles/telemono')
  await mkdir(profile,{recursive:true})
  const put=async(path,contents='')=>{
    const file=join(source,path)
    await mkdir(join(file,'..'),{recursive:true})
    await writeFile(file,contents)
  }
  await put('apps/cli/package.json',JSON.stringify({version:candidate}))
  await put('apps/cli/lib/bin.js')
  for(const [name,path] of Object.entries(runtimePackages([],false,true,false,true))){
    await put('packages/'+path+'/package.json',JSON.stringify({name:'@deepseek-ai/'+name}))
    await put('packages/'+path+'/lib/index.js')
  }
  await assert.rejects(prepare(root,source,false),/version mismatch/)
  await assert.rejects(prepare(root,source,true),/fresh isolated profile/)
  assert.deepEqual(await readdir(profile),[])
})
