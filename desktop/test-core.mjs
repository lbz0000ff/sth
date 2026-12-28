import {serve,request} from '../core/local.mjs'
import {mkdtemp,mkdir,writeFile,readFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {fixtureWindow} from './fixture-window.mjs'
import assert from 'node:assert/strict'
const home=await mkdtemp(join(tmpdir(),'telemono-ui-'))
const service=await serve(home,resolve(process.env.TELEMONO_DSH||'deepseek-harness'),true)
try{
  const share=process.argv.includes('--share')
  if(share){
    await mkdir(join(home,'folder-fixture'))
    await writeFile(join(home,'folder-fixture','visible-fixture.txt'),'PRIVATE_CONTENT')
  }
  await fixtureWindow(home,false,share)
  if(share){
    const log=async root=>(await readFile(join(root,'device/audit.jsonl'),'utf8')).trim().split('\n').map(JSON.parse)
    const events=await log(join(home,'terminal'))
    assert.deepEqual(events.map(e=>e.event),['grant','revoke','grant','requested','completed','revoke'])
    assert((await log(home)).some(e=>e.event==='received'&&e.requestId===events[4].requestId))
    console.log('PASS revoke, grant again, main agent, matched desktop and Core receipts')
  }
  const {items}=await request(home,'history')
  assert.deepEqual(items.map(x=>x.role),['user','assistant'])
  console.log('PASS isolated UI -> protocol -> Core -> local model -> UI',home)
}finally{await service.close()}
