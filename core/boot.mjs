import {mkdir,readFile,writeFile,copyFile,symlink,realpath,rename} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {spawn} from 'node:child_process'

import {compatibility,runtimePackages,profileFor} from './adapter.mjs'
const here=import.meta.dirname
// dsh-base enables process-wide TUI tools. Only the personal presets own tools here.
const scoped = ('tool-plugin-manager tool-bash tool-pwsh tool-jobs tool-fs tool-fs-search skill-filesystem tool-skill '+
  'command-goal tool-goal plan-mode compaction-basic command-compact tool-result-pruner tool-subagent-control '+
  'tool-subagent tool-subagent-fork workflow-ptc tool-workflow agent-instructions tool-todo tool-web').split(' ')
export async function prepare(root,source,fixture=false,uiPort,ssh=[]){
  const home=join(root,'home'),workspace=join(root,'workspace')
  const active=ssh.length>0||existsSync(join(root,'environment-routing'))
  const {issues,modern,version}=await compatibility(source,!!uiPort,ssh,fixture,active)
  const packages=runtimePackages(ssh,!!uiPort,fixture,active,modern)
  if(issues.length)throw Error(issues.join(', '))
  const profileName=profileFor(root)
  const profile=join(home,'profiles',profileName)
  const marker=join(profile,'.telemono-candidate')
  if(modern&&existsSync(profile)&&!existsSync(marker))throw Error('Candidate requires a fresh isolated profile')
  if(!modern&&existsSync(marker))throw Error('Cannot downgrade a candidate profile')
  if(modern){
    await mkdir(profile,{recursive:true,mode:0o700})
    if(!existsSync(marker))await writeFile(marker,version,{flag:'wx'})
  }
  const modules=join(profile,'node_modules')
  const bundle=join(modules,'@local/dsh-personal-agent')
  const src=join(here,'../personal-agent-bundle')
  await mkdir(join(bundle,'locale'),{recursive:true,mode:0o700})
  await mkdir(workspace,{recursive:true})
  const pkg=JSON.parse(await readFile(join(src,'package.json'),'utf8'))
  if(modern)pkg.engines.dsh=version
  const files=['host','api','remote','runtime','tools','topics','history','rolling','schedules']
  for(const name of files)await copyFile(join(src,name+'.mjs'),join(bundle,name+'.mjs'))
  for(const lang of ['zh','en'])await copyFile(join(src,'locale',lang+'.json'),join(bundle,'locale',lang+'.json'))
  for(const file of ['driver.mjs','device.mjs','device-channel.mjs'])await copyFile(join(here,file),join(bundle,file))
  if(modern&&active)await copyFile(join(here,'exec-host.mjs'),join(bundle,'exec-host.mjs'))
  if(fixture)await copyFile(join(src,'tests/fixture.mjs'),join(bundle,'fixture.mjs'))
  if(uiPort){
    for(const name of ['client.js','icon.svg'])await copyFile(join(src,name),join(bundle,name))
  }else{
    delete pkg.exports['./client']
    delete pkg.exports['./icon']
    delete pkg.dsh.client
  }
  delete pkg.scripts
  delete pkg.files
  pkg.exports['./driver']='./driver.mjs'
  await writeFile(join(bundle,'package.json'),JSON.stringify(pkg))
  await mkdir(join(modules,'@deepseek-ai'),{recursive:true})
  for(const name of Object.keys(packages)){
    const link=join(modules,'@deepseek-ai',name)
    const dir=await realpath(join(source,'packages',packages[name]))
    try{await symlink(dir,link,process.platform==='win32'?'junction':'dir')}
    catch(e){if(e.code!=='EEXIST'||await realpath(link)!==dir)throw e}
  }
  // DSH PluginManager owns subsequent edits, including bundle order and disabled packages.
  const manifest={name:'telemono-profile',private:true,
    dependencies:{[pkg.name]:'file:'+bundle},dsh:{profile:{bundles:['@deepseek-ai/dsh-base',pkg.name]}}}
  try{await writeFile(join(profile,'package.json'),JSON.stringify(manifest),{flag:'wx'})}
  catch(e){if(e.code!=='EEXIST')throw e}
  const manifestPath=join(profile,'package.json')
  const installed=JSON.parse(await readFile(manifestPath,'utf8'))
  const bundles=installed.dsh.profile.bundles
  const web='@deepseek-ai/dsh-web-app'
  if(!!uiPort!==bundles.includes(web)){
    if(uiPort)bundles.splice(1,0,web)
    else installed.dsh.profile.bundles=bundles.filter(id=>id!==web)
    const tmp=manifestPath+'.'+process.pid
    await writeFile(tmp,JSON.stringify(installed,null,2)+'\n',{flag:'wx'})
    await rename(tmp,manifestPath)
  }
  const patch=await readFile(join(src,'cordis.patch.yml'),'utf8')
  // Keep the selector mounted after restart even if a previously chosen host is absent.
  if(active)await writeFile(join(root,'environment-routing'),'1')
  const rows=active?[
    {id:'telemono-environments',name:'@deepseek-ai/dsh-environment'},
    ...ssh.map((host,i)=>fixture&&host==='fixture-local'
      ?{id:'telemono-local-test',name:'@deepseek-ai/dsh-environment-local',config:{handle:'fixture-local',cwd:workspace}}
      :{id:'telemono-ssh-'+i,name:'@deepseek-ai/dsh-environment-ssh',config:{host,handle:'ssh-'+host,displayName:host}}),
    {id:'telemono-tool-environment',name:'@deepseek-ai/dsh-tool-environment',config:{style:'switch',allowHostSwitch:false}},
    ...(uiPort?[{id:'telemono-client-environment',name:'@deepseek-ai/dsh-client-ui-environment'}]:[])
  ]:[]
  if(modern)for(const row of rows){
    if(row.id==='telemono-client-environment')row.config={workspaces:join(home,'data','client-ui-exec-host','workspaces')}
    if(row.id==='telemono-tool-environment'){
      row.name='@deepseek-ai/dsh-exec-host-policy'
      row.config={style:'switch'}
    }else row.name=row.name.replace('environment','exec-host')
  }
  const environments=active?'\n- insert: '+JSON.stringify(rows)+'\n':''
  await writeFile(join(bundle,'cordis.patch.yml'),patch+environments+(uiPort?`
- insert:
    - id: telemono-driver
      name: '@local/dsh-personal-agent/driver'
`:`
${scoped.map(id=>'- id: '+id+'\n  disabled: true').join('\n')}
- id: agent-preset-registry
  disabled: false
  config: { default: personal }
- id: hmr
  disabled: true
- insert:
    - id: workspace
      name: '@deepseek-ai/dsh-workspace'
    - id: session-controller
      name: '@deepseek-ai/dsh-api-session-controller'
    - id: schedule
      name: '@deepseek-ai/dsh-schedule'
    - id: telemono-driver
      name: '@local/dsh-personal-agent/driver'
`))
  for(const [name,data] of [['cordis.yml','[]\n'],['cordis.patch.yml',fixture?'- id: agent-default-model\n  config: { provider: personal-fixture, model: fixture }\n':'[]\n']]){
    try{await writeFile(join(profile,name),data,{flag:'wx'})}catch(e){if(e.code!=='EEXIST')throw e}
  }
  return {home,workspace,bundle,profileName}
}
export async function launch(root,source,fixture=false,uiPort,ssh=[]){
  const {home,workspace,profileName}=await prepare(root,source,fixture,uiPort,ssh)
  const args=uiPort?['--no-open','--host','127.0.0.1','--port',String(uiPort)]:[]
  return spawn(process.execPath,['apps/cli/lib/bin.js','--profile',profileName,...args],{cwd:source,windowsHide:true,
    env:{...process.env,DSH_HOME:home,TELEMONO_DEVICE_ROOT:root,DSH_PERSONAL_WORKSPACE:workspace,DSH_PERMISSION_MODE:'read-only',TELEMONO_UI:uiPort?'1':'0',TELEMONO_FIXTURE:fixture?'1':'0'},
    stdio:['pipe','pipe','pipe']})
}

