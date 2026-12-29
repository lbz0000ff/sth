import {spawnSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {sourcePath} from './adapter.mjs'
const cwd=resolve(import.meta.dirname,'..')
const source=process.env.TELEMONO_DSH?sourcePath():join(cwd,'deepseek-harness')
if(!existsSync(join(cwd,'protocol/test.mjs')))throw Error('Full compatibility tests require the Telemono source checkout')
for(const args of [
  ['--test','personal-agent-bundle/tests/upstream-history.mjs'],
  ['core/index.mjs','doctor','--ui','--execution','--fixture'],
  ['--test','desktop/archive.test.mjs','desktop/task-notices.test.mjs','protocol/identity.test.mjs','core/adapter.test.mjs','core/exec-host.test.mjs','plugins/inspect.test.mjs'],
  ['core/device.test.mjs'],['core/device-share.test.mjs'],['core/test.mjs'],['core/environment.test.mjs'],['core/pairing.test.mjs'],['core/qr.test.mjs'],['protocol/test.mjs'],['core/ui.test.mjs'],['core/mobile.test.mjs',...(process.argv.includes('--handoff')?['--handoff']:[])]
]){
  const result=spawnSync(process.execPath,args,{cwd,env:{...process.env,TELEMONO_DSH:source},windowsHide:true,stdio:'inherit'})
  if(result.error)throw result.error
  if(result.status!==0)process.exit(result.status??1)
}
