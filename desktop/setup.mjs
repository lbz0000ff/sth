import {app,BrowserWindow,ipcMain} from 'electron'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {diagnose} from './diagnose.mjs'
import {validTarget} from './routes.mjs'

export const settingsPath=join(import.meta.dirname,'settings.html')
export function setup(win,first,smoke,history,info,save){
  let child
  function open(){
    if(first){if(!smoke)win.show();return}
    if(child&&!child.isDestroyed()){if(!smoke)child.show();return child}
    const w=child=new BrowserWindow({parent:win,width:570,height:760,minWidth:370,minHeight:510,show:false,
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,preload:join(import.meta.dirname,'settings.cjs')}})
    w.removeMenu()
    w.webContents.on('will-navigate',e=>e.preventDefault())
    w.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    w.once('ready-to-show',()=>{if(!smoke&&!w.isDestroyed())w.show()})
    void w.loadFile(settingsPath)
    return w
  }
  ipcMain.on('open-settings',e=>{
    if(e.sender===win.webContents&&e.senderFrame===e.sender.mainFrame&&e.senderFrame.url.startsWith('file:'))open()
  })
  ipcMain.handle('desktop:settings',async(e,action,data)=>{
    const owner=first?win:child
    if(!owner||owner.isDestroyed()||e.sender!==owner.webContents||e.senderFrame!==e.sender.mainFrame||e.senderFrame.url!==pathToFileURL(settingsPath).href)throw Error()
    if(action==='sessions')return history?.sessions()??[]
    if(action==='messages')return history.read(data)
    const local=!app.isPackaged||await readFile(join(process.resourcesPath,'local.json'),'utf8').then(s=>{
      const cfg=JSON.parse(s);return existsSync(cfg.config)&&existsSync(cfg.node)
    }).catch(()=>false)
    if(action==='read')return {...info(),local,testing:!!smoke}
    if(action==='check')return validTarget(data.target)?diagnose(data.target):{message:'请填写 用户名@主机名，例如 user@server。'}
    if(action!=='save'||smoke||!['local','pi','full'].includes(data.host))throw Error()
    if(data.host==='local'?!local:!validTarget(data.target))throw Error()
    await save(data.host,data.host==='local'?info().target:data.target,owner)
  })
  return open
}
