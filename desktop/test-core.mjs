import {serve,request} from '../core/local.mjs'
import {mkdtemp,readFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const home=await mkdtemp(join(tmpdir(),'telemono-ui-'))
const service=await serve(home,resolve(process.env.TELEMONO_DSH||'deepseek-harness'),true)
try{
  const child=spawn((process.env.TELEMONO_ELECTRON||process.env.LIUSHENG_ELECTRON)||'E:/hardware-agent/node_modules/electron/dist/electron.exe',
    [...((process.env.TELEMONO_ELECTRON||process.env.LIUSHENG_ELECTRON)?[]:[resolve('desktop')]),'--verify-pi'],
    {windowsHide:true,stdio:'ignore',env:{...process.env,TELEMONO_TEST_HOME:home,P8443_FIXTURE:'1',P8443_NODE:process.execPath,P8443_BRIDGE:resolve('protocol/bridge.mjs')}})
  const [code]=await once(child,'exit')
  assert.equal(code,0)
  const check=JSON.parse(await readFile(join(home,'pi-check.json')))
  assert.equal(check.test,true)
  assert.equal(check.backend,'telemono-core')
  const {items}=await request(home,'history')
  assert.deepEqual(items.map(x=>x.role),['user','assistant'])
  console.log('PASS isolated UI -> protocol -> Core -> local model -> UI',home)
}finally{await service.close()}
