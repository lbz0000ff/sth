import {join,resolve} from 'node:path'
import {existsSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

export const candidate='0.4.0-rc.1'
export const testedRevision='da0d9842537f4ce472691d53ad9467eaa5a0b0a8'
export const sourcePath=()=>resolve(process.env.TELEMONO_DSH||process.env.PROJECT8443_DSH||join(import.meta.dirname,'../deepseek-harness'))
export const profileFor=root=>existsSync(join(root,'home/profiles/project8443'))?'project8443':'telemono'
export const modules={'dsh-workspace':'workspace/workspace','dsh-api-session-controller':'api/session-controller'}
export function runtimePackages(ssh=[],ui=false,fixture=false,active=ssh.length>0,modern=false){
  if(!Array.isArray(ssh)||new Set(ssh).size!==ssh.length||ssh.some(host=>typeof host!=='string'||!/^[A-Za-z0-9][A-Za-z0-9.-]{0,62}$/.test(host)))throw Error('Expected distinct SSH aliases')
  if(active&&modern)return {...modules,'dsh-exec-host-policy':'experimental/exec-host-policy',
    'dsh-exec-host':'experimental/exec-host','dsh-exec-host-ssh':'experimental/exec-host-ssh',
    'dsh-fs-exec-host':'fs/fs-exec-host',
    ...(ui?{'dsh-client-ui-exec-host':'experimental/client-ui-exec-host'}:{}),
    ...(fixture?{'dsh-exec-host-local':'experimental/exec-host-local'}:{})}
  return active?{...modules,'dsh-tool-environment':'experimental/tool-environment',
    ...(ui?{'dsh-client-ui-environment':'experimental/client-ui-environment'}:{}),
    ...(fixture?{'dsh-environment-local':'experimental/environment-local'}:{}),'dsh-environment':'experimental/environment','dsh-environment-ssh':'experimental/environment-ssh'}:modules
}
export async function compatibility(source,ui=false,ssh=[],fixture=false,active=ssh.length>0){
  const json=async file=>JSON.parse(await readFile(file,'utf8'))
  const expected=(await json(join(import.meta.dirname,'../personal-agent-bundle/package.json'))).engines.dsh
  const issues=[]
  let version
  try{version=(await json(join(source,'apps/cli/package.json'))).version}catch{}
  const modern=version===candidate
  if(!version||(version!==expected&&!(modern&&fixture)))issues.push('DSH CLI version mismatch, expected '+expected)
  for(const file of ['apps/cli/lib/bin.js',...(ui?['apps/web/dist/index.html']:[])]){
    if(!existsSync(join(source,file)))issues.push('Missing build: '+file)
  }
  for(const [name,path] of Object.entries(runtimePackages(ssh,ui,fixture,active,modern))){
    const dir=join(source,'packages',path)
    try{
      if((await json(join(dir,'package.json'))).name!=='@deepseek-ai/'+name||!existsSync(join(dir,'lib/index.js')))throw Error()
    }catch{issues.push('Missing or incompatible package: '+name)}
  }
  return {version,expected,issues,modern}
}
// Inspect installed packages without starting a daemon or contacting SSH targets.
export async function executionLayout(source,ui){
  const modern=existsSync(join(source,'packages/experimental/exec-host-policy/package.json'))
  const names=modern?['exec-host','exec-host-ssh','exec-host-policy',...(ui?['client-ui-exec-host']:[])]:
    ['environment','environment-ssh','tool-environment',...(ui?['client-ui-environment']:[])]
  const missing=[]
  for(const name of names){
    const dir=join(source,'packages/experimental',name)
    const pkg=await readFile(join(dir,'package.json'),'utf8').then(JSON.parse).catch(()=>null)
    if(pkg?.name!=='@deepseek-ai/dsh-'+name||!existsSync(join(dir,'lib/index.js')))missing.push(name)
  }
  return {policy:modern?'execHostPolicy':'toolEnvironments',missing}
}
export async function doctor(source,ui,execution=false,fixture=false){
  const result=await compatibility(source,ui,[],fixture,execution)
  result.fixtureOnly=fixture&&result.modern
  if(execution){
    result.execution=await executionLayout(source,ui)
    if(result.execution.missing.length)result.issues.push('Missing execution packages: '+result.execution.missing.join(', '))
    if(result.execution.policy==='execHostPolicy'&&!result.fixtureOnly)result.issues.push('Requires per-session host authorization. Legacy allowHostSwitch is unsupported.')
  }
  const revision=await promisify(execFile)('git',['-C',source,'rev-parse','HEAD'],{windowsHide:true,timeout:4000}).then(r=>r.stdout.trim(),()=>null)
  const modified=await promisify(execFile)('git',['-C',source,'status','--porcelain','--untracked-files=no'],{windowsHide:true,timeout:6000}).then(r=>!!r.stdout.trim(),()=>null)
  return {...result,testedRevision,revision,modified,requiresRegression:revision!==testedRevision||modified!==false}
}
