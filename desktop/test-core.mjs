import {serve,request} from '../core/local.mjs'
import {mkdtemp} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {fixtureWindow} from './fixture-window.mjs'
import assert from 'node:assert/strict'
const home=await mkdtemp(join(tmpdir(),'telemono-ui-'))
const service=await serve(home,resolve(process.env.TELEMONO_DSH||'deepseek-harness'),true)
try{
  await fixtureWindow(home)
  const {items}=await request(home,'history')
  assert.deepEqual(items.map(x=>x.role),['user','assistant'])
  console.log('PASS isolated UI -> protocol -> Core -> local model -> UI',home)
}finally{await service.close()}
