import {join,resolve} from 'node:path'
import {existsSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

export const testedRevision='da0d9842537f4ce472691d53ad9467eaa5a0b0a8'
export const sourcePath=()=>resolve(process.env.TELEMONO_DSH||process.env.PROJECT8443_DSH||join(import.meta.dirname,'../deepseek-harness'))
export const profileFor=root=>existsSync(join(root,'home/profiles/project8443'))?'project8443':'telemono'
export const modules={'dsh-workspace':'workspace/workspace','dsh-api-session-controller':'api/session-controller'}
export function runtimePackages(ssh=[],ui=false,fixture=false,active=ssh.length>0){
  if(!Array.isArray(ssh)||new Set(ssh).size!==ssh.length||ssh.some(host=>typeof host!=='string'||!/^[A-Za-z0-9][A-Za-z0-9.-]{0,62}$/.test(host)))throw Error('Expected distinct SSH aliases')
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
  if(!version||version!==expected)issues.push('DSH CLI version mismatch, expected '+expected)
  for(const file of ['apps/cli/lib/bin.js',...(ui?['apps/web/dist/index.html']:[])]){
    if(!existsSync(join(source,file)))issues.push('Missing build: '+file)
  }
  for(const [name,path] of Object.entries(runtimePackages(ssh,ui,fixture,active))){
    const dir=join(source,'packages',path)
    try{
      if((await json(join(dir,'package.json'))).name!=='@deepseek-ai/'+name||!existsSync(join(dir,'lib/index.js')))throw Error()
    }catch{issues.push('Missing or incompatible package: '+name)}
  }
  return {version,expected,issues}
}
export async function doctor(source,ui){
  const result=await compatibility(source,ui)
  const revision=await promisify(execFile)('git',['-C',source,'rev-parse','HEAD'],{windowsHide:true,timeout:4000}).then(r=>r.stdout.trim(),()=>null)
  const modified=await promisify(execFile)('git',['-C',source,'status','--porcelain','--untracked-files=no'],{windowsHide:true,timeout:6000}).then(r=>!!r.stdout.trim(),()=>null)
  return {...result,testedRevision,revision,modified,requiresRegression:revision!==testedRevision||modified!==false}
}
