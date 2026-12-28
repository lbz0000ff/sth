import {readFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {createRequire} from 'node:module'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'

export async function fixtureWindow(home,handoff=false,share=false){
  const packaged=process.env.TELEMONO_ELECTRON||process.env.LIUSHENG_ELECTRON
  const runtime=packaged||process.env.TELEMONO_ELECTRON_DEV||createRequire(import.meta.url)('electron')
  const child=spawn(runtime,
    [...(packaged?[]:[resolve('desktop')]),'--verify-pi'],
    {timeout:45000,windowsHide:true,stdio:'ignore',env:{...process.env,TELEMONO_TEST_HOME:home,P8443_FIXTURE:'1',TELEMONO_SHARE_TEST:share?'1':'0',TELEMONO_SHARE_CLI:resolve('core/index.mjs'),TELEMONO_HANDOFF:handoff?'1':'0',P8443_NODE:process.execPath,P8443_BRIDGE:resolve('protocol/bridge.mjs')}})
  const [code]=await once(child,'exit')
  assert.equal(code,0,await readFile(join(home,'share-phase.txt'),'utf8').catch(()=>undefined))
  const check=JSON.parse(await readFile(join(home,'pi-check.json')))
  assert.equal(check.test,true)
  assert.equal(check.backend,'telemono-core')
}
