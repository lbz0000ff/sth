import {mkdir,readFile,writeFile,copyFile,symlink,realpath,rename} from 'node:fs/promises'
import {join} from 'node:path'
import {spawn} from 'node:child_process'

import {existsSync} from 'node:fs'
const here=import.meta.dirname
// dsh-base enables process-wide TUI tools. Only the personal presets own tools here.
const scoped = ('tool-plugin-manager tool-bash tool-pwsh tool-jobs tool-fs tool-fs-search skill-filesystem tool-skill '+
  'command-goal tool-goal plan-mode compaction-basic command-compact tool-result-pruner tool-subagent-control '+
  'tool-subagent tool-subagent-fork workflow-ptc tool-workflow agent-instructions tool-todo tool-web').split(' ')
export async function prepare(root,source,fixture=false,uiPort){
  const home=join(root,'home'),workspace=join(root,'workspace')
  const profileName=existsSync(join(home,'profiles','project8443'))?'project8443':'telemono'
  const profile=join(home,'profiles',profileName)
  const modules=join(profile,'node_modules')
  const bundle=join(modules,'@local/dsh-personal-agent')
  const src=join(here,'../personal-agent-bundle')
  await mkdir(join(bundle,'locale'),{recursive:true,mode:0o700})
  await mkdir(workspace,{recursive:true})
  const pkg=JSON.parse(await readFile(join(src,'package.json'),'utf8'))
  const cli=JSON.parse(await readFile(join(source,'apps/cli/package.json'),'utf8'))
  if(cli.version!==pkg.engines.dsh)throw Error('DSH version mismatch: expected '+pkg.engines.dsh)
  const files=['host','api','remote','runtime','tools','topics','history','rolling','schedules']
  for(const name of files)await copyFile(join(src,name+'.mjs'),join(bundle,name+'.mjs'))
  for(const lang of ['zh','en'])await copyFile(join(src,'locale',lang+'.json'),join(bundle,'locale',lang+'.json'))
  await copyFile(join(here,'driver.mjs'),join(bundle,'driver.mjs'))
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
  for(const name of ['dsh-workspace','dsh-api-session-controller']){
    const link=join(modules,'@deepseek-ai',name)
    const dir=await realpath(join(source,'packages',name==='dsh-workspace'?'workspace/workspace':'api/session-controller'))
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
  await writeFile(join(bundle,'cordis.patch.yml'),patch+(uiPort?`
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
export async function launch(root,source,fixture=false,uiPort){
  const {home,workspace,profileName}=await prepare(root,source,fixture,uiPort)
  const args=uiPort?['--no-open','--host','127.0.0.1','--port',String(uiPort)]:[]
  return spawn(process.execPath,['apps/cli/lib/bin.js','--profile',profileName,...args],{cwd:source,windowsHide:true,
    env:{...process.env,DSH_HOME:home,DSH_PERSONAL_WORKSPACE:workspace,DSH_PERMISSION_MODE:'read-only',TELEMONO_UI:uiPort?'1':'0',TELEMONO_FIXTURE:fixture?'1':'0'},
    stdio:['pipe','pipe','pipe']})
}

