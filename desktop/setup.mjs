import {app,BrowserWindow,ipcMain,dialog} from 'electron'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {diagnose} from './diagnose.mjs'
import {spawn} from 'node:child_process'
import {share} from '../core/device-relay.mjs'
import {routes,validTarget} from './routes.mjs'

export const settingsPath=join(import.meta.dirname,'settings.html')
export function setup(win,first,smoke,history,info,save){
  let child,grant,cleanup,choosing=false,receipt=null
  function revoke(){
    if(!grant)return
    grant.abort()
    receipt={message:'已停止共享。已传送的文件名无法撤回。'}
    return cleanup
  }
  async function choose(owner){
    const {target,coreId}=info()
    if(!coreId||!validTarget(target)||choosing||grant||first)throw Error()
    choosing=true
    try{
      const test=smoke&&process.env.P8443_FIXTURE==='1'&&process.env.TELEMONO_SHARE_TEST==='1'
      if(smoke&&!test)throw Error()
      let directory
      if(test)directory=join(smoke,'folder-fixture')
      else{
        const result=await dialog.showOpenDialog(owner,{title:'选择要共享一次的文件夹',properties:['openDirectory']})
        if(result.canceled||!result.filePaths.length)return
        directory=result.filePaths[0]
        const consent=await dialog.showMessageBox(owner,{type:'question',title:'一次性共享',
          message:'允许 '+target+' 的主助手读取一次文件名？',
          detail:directory+'\n仅当前层，最多 100 个名称，不含文件内容。20 秒内任何能访问主会话的人都可触发。文件名可能发送给模型服务。关闭设置会停止共享。',
          buttons:['取消','允许一次'],defaultId:0,cancelId:0})
        if(consent.response!==1)return
      }
      if(owner.isDestroyed()||info().coreId!==coreId||info().target!==target)throw Error()
      const controller=grant=new AbortController()
      const ssh=join(process.env.SystemRoot||'','System32/OpenSSH/ssh.exe')
      const proc=test?spawn(process.env.P8443_NODE,[process.env.TELEMONO_SHARE_CLI,'device','relay'],{
        windowsHide:true,env:{...process.env,TELEMONO_HOME:smoke},stdio:['pipe','pipe','ignore']}):
        spawn(ssh,[...routes(undefined,target).next().args,'-o','ClearAllForwardings=yes',target,'~/.local/bin/telemono device relay'],
          {windowsHide:true,stdio:['pipe','pipe','ignore']})
      receipt={message:'正在核对主机…'}
      cleanup=share(join(app.getPath('userData'),'terminal'),directory,proc,()=>{
        if(controller===grant&&!controller.signal.aborted)receipt={message:'等待主助手读取，最长 20 秒。',ready:true}
      },controller.signal,coreId).then(id=>{
        if(controller===grant&&!controller.signal.aborted)receipt={message:'已传送一次，授权结束。回执 '+id,done:true}
      },()=>{
        if(controller===grant&&!controller.signal.aborted)receipt={message:'已过期或连接失败，未确认传送。'}
      }).finally(()=>{if(controller===grant)grant=null})
    }finally{choosing=false}
  }
  app.on('before-quit',revoke)
  function open(){
    if(first){if(!smoke)win.show();return}
    if(child&&!child.isDestroyed()){if(!smoke)child.show();return child}
    const w=child=new BrowserWindow({parent:win,width:570,height:760,minWidth:370,minHeight:510,show:false,
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,preload:join(import.meta.dirname,'settings.cjs')}})
    w.once('closed',revoke)
    w.webContents.on('render-process-gone',revoke)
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
    if(action==='share'||action==='revoke'||action==='share-status'){
      if(action==='share')await choose(owner)
      if(action==='revoke')await revoke()
      return {...receipt,active:!!grant}
    }
    if(action==='sessions')return history?.sessions()??[]
    if(action==='messages')return history.read(data)
    const local=!app.isPackaged||await readFile(join(process.resourcesPath,'local.json'),'utf8').then(s=>{
      const cfg=JSON.parse(s);return existsSync(cfg.config)&&existsSync(cfg.node)
    }).catch(()=>false)
    if(action==='read')return {...info(),local,testing:!!smoke}
    if(action==='check')return validTarget(data.target)?diagnose(data.target):{message:'请填写 用户名@主机名，例如 user@server。'}
    if(action!=='save'||smoke||!['local','pi','full'].includes(data.host))throw Error()
    if(data.host==='local'?!local:!validTarget(data.target))throw Error()
    revoke()
    await save(data.host,data.host==='local'?info().target:data.target,owner)
  })
  return open
}
