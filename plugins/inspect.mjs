import {readFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

// Metadata only. Never import the inspected package or run its lifecycle hooks.
export async function inspect(path,host='linux',device='win32'){
  const pkg=JSON.parse(await readFile(path,'utf8'))
  const checkout=process.env.TELEMONO_DSH||process.env.PROJECT8443_DSH||resolve(import.meta.dirname,'../deepseek-harness')
  const {assertBundlePlatform,UnsupportedBundlePlatformError}=await import(
    pathToFileURL(resolve(checkout,'packages/boot/app-boot/lib/index.js')))
  const {bundle,client}=pkg.dsh??{}
  const extra=pkg.telemono
  const reasons=[]
  let hostStatus=bundle?'review':'no-bundle'
  if(bundle){
    try{assertBundlePlatform(bundle.platforms,host)}
    catch(e){
      hostStatus=e instanceof UnsupportedBundlePlatformError?'unsupported':'invalid'
      reasons.push(e.message)
    }
  }
  let ui='none'
  if(client){
    ui=!pkg.exports?.['./client']?'check-entry':client.platform==='web'?'requires-dsh-web':'check-platform'
    if(ui==='requires-dsh-web')reasons.push('Core v1 does not serve the DSH Web module graph')
  }
  if(pkg.dshGo)reasons.push('DSH-Go native contributions require a separate adapter')
  let deviceStatus='none'
  if(extra!==undefined){
    const list=v=>Array.isArray(v)&&v.length>0&&v.every(s=>typeof s==='string'&&s.trim())
    if(extra?.version!==1||!list(extra.devices)||!list(extra.capabilities)||
      Object.keys(extra).some(k=>!['version','devices','capabilities'].includes(k))){
      deviceStatus='invalid'
      reasons.push('Unknown or malformed telemono declaration')
    }else{
      deviceStatus=extra.devices.includes(device)?'executor-required':'unsupported'
    }
  }
  return {name:pkg.name,engine:pkg.engines?.dsh,host,hostStatus,ui,
    inject:client?.inject??[],dshGo:!!pkg.dshGo,device,deviceStatus,
    requested:deviceStatus==='executor-required'?extra.capabilities:[],reasons}
}
