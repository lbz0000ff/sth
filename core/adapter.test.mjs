import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {prepare} from './boot.mjs'
import {compatibility,sourcePath} from './adapter.mjs'

test('reject an absent DSH build before creating profile files',async()=>{
  const root=await mkdtemp(join(tmpdir(),'telemono-compat-'))
  await assert.rejects(prepare(root,root),/version mismatch/)
  assert.deepEqual(await readdir(root),[])
})
test('current CLI dependencies satisfy the adapter',async()=>{
  assert.deepEqual((await compatibility(sourcePath())).issues,[])
})
