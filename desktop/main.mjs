import {taskNotices} from './task-notices.mjs'
import {archive,repairArchive,checkedHistory} from './archive.mjs'
import {app,safeStorage,BrowserWindow,Menu,Tray,Notification,globalShortcut,ipcMain,nativeTheme} from 'electron'
import {join} from 'node:path'
import {readFile,writeFile} from 'node:fs/promises'
import {writeFileSync,existsSync} from 'node:fs'
import {shell,dialog} from 'electron'
import {piTunnel} from './pi.mjs'
import {coreLink} from './core-link.mjs'
import {loadDeployment} from '../personal-agent-config.mjs'
import {defaultTarget,validTarget} from './routes.mjs'
import {setup,settingsPath} from './setup.mjs'
import {createHash} from 'node:crypto'
import {monitor} from './service.mjs'

const id='Local.Telemono.Desktop'
const smoke=process.env.TELEMONO_TEST_HOME || process.env.LIUSHENG_TEST_HOME
const verifyPi=smoke && process.argv.includes('--verify-pi')
const previous=join(app.getPath('appData'),'留声')
if(smoke) app.setPath('userData',smoke)
else if(existsSync(join(previous,'host.json'))||existsSync(join(previous,'window.json')))app.setPath('userData',previous)
app.setAppUserModelId(id)
if(!app.requestSingleInstanceLock()) app.exit()
else {
  let history,historyError=false
  let win,tray,quitting=false,current,loaded,status='正在连接',lastNotice=0
  let pi=true,full=false,tunnel,latency,route
  const choice=join(app.getPath('userData'),'host.json')
  let target=defaultTarget,openSettings,first=false
  async function switchHost(next,address=target,owner=win){
    if(!first&&address===target&&next===(full?'full':pi?'pi':'local')){if(owner!==win)owner.close();return menu()}
    const {response}=await dialog.showMessageBox(owner,{type:'question',title:'Telemono',
      message:'打开'+(next==='local'?'Windows 本机':next==='full'?address+' 完整界面':address+' 精简会话')+'？',detail:'桌面窗口将重新打开。两台主机的历史独立，请先保存草稿。后台任务会留在原主机上继续运行。',
      buttons:['切换主机','取消'],defaultId:1,cancelId:1})
    if(response!==0)return menu()
    await writeFile(choice,JSON.stringify({host:next,target:address}))
    app.relaunch({args:process.argv.slice(1).filter(arg=>arg!=='--hidden'&&arg!=='--full')})
    app.quit()
  }
  const preferences=join(app.getPath('userData'),'window.json')
  const started=performance.now()
  function pin(){win.setAlwaysOnTop(!win.isAlwaysOnTop());menu()}
  const show=()=>{if(!win)return; if(win.isMinimized())win.restore();win.show();win.focus()}
  app.on('second-instance',()=>{if(!smoke)show()})
  app.on('before-quit',()=>{
    quitting=true
    tunnel?.close()
    if(!smoke && win && !win.isDestroyed()){
      const {width,height}=win.getNormalBounds()
      try{writeFileSync(preferences,JSON.stringify({width,height,zoom:win.webContents.getZoomFactor()}))}catch{}
    }
  })
  app.on('will-quit',()=>{globalShortcut.unregisterAll();history?.close()})
  function menu(){
    if(!tray)return
    tray.setContextMenu(Menu.buildFromTemplate([
      {label:(pi?target:'Windows 本机')+' · '+status+(pi&&latency!=null?' · '+latency+' ms':''),enabled:false},
      {label:'连接设置…',click:openSettings},
      {label:'切换主机',submenu:[
        {label:'远程 · 完整界面',type:'radio',checked:full,click:()=>switchHost('full')},
        {label:'远程 · 精简界面',type:'radio',checked:pi&&!full,click:()=>switchHost('pi')},
        {label:'Windows 本机',type:'radio',checked:!pi,click:()=>switchHost('local')}
      ]},
      {label:'打开Telemono',click:show,accelerator:globalShortcut.isRegistered('Ctrl+Alt+L')?'Ctrl+Alt+L':undefined},
      {label:'窗口置顶',type:'checkbox',checked:win.isAlwaysOnTop(),accelerator:'Ctrl+Shift+T',click:pin},
      {label:'登录时后台启动',type:'checkbox',checked:app.getLoginItemSettings({args:['--hidden']}).openAtLogin,
        click:item=>{app.setLoginItemSettings({openAtLogin:item.checked,args:['--hidden']});menu()}},
      {label:'退出桌面端（保留服务）',click:()=>app.quit()}
    ]))
  }
  async function start(){
    await app.whenReady()
    const saved=smoke?null:await readFile(choice,'utf8').then(JSON.parse).catch(()=>null)
    if(validTarget(saved?.target))target=saved.target
    first=smoke?process.argv.includes('--verify-setup'):!process.argv.includes('--full')&&(!['local','full','pi'].includes(saved?.host)||(saved.target!==undefined&&!validTarget(saved.target)))
    const host=smoke?(verifyPi?'pi':process.env.TELEMONO_FULL_TEST?'full':'local'):
      saved?.host
    full=host==='full'||(!smoke&&process.argv.includes('--full'))
    pi=full||host!=='local'
    const addressLabel=pi?target:'Windows 本机'
    let hostLabel=addressLabel
    function bindHost(coreId){
      hostLabel=coreId?'core:'+coreId:addressLabel
      try{history?.bind(coreId,addressLabel)}catch{historyError=true}
    }
    try{
      if(!safeStorage.isEncryptionAvailable())throw Error()
      history=archive(join(app.getPath('userData'),'history.sqlite'),safeStorage)
    }catch{historyError=true}
    function savePage(page){
      try{history?.save(hostLabel,page)}catch{historyError=true}
    }
    const icon=join(import.meta.dirname,'icon.png')
    const styles=readFile(join(import.meta.dirname,'window.css'),'utf8')
    const prefs=await readFile(preferences,'utf8').then(JSON.parse).catch(()=>null)
    const size=(v,d)=>Number.isInteger(v)&&v>=420&&v<=7680?v:d
    win=new BrowserWindow({width:size(prefs?.width,1180),height:size(prefs?.height,820),minWidth:380,minHeight:420,show:false,title:'Telemono',icon,backgroundColor:nativeTheme.shouldUseDarkColors?'#272420':'#f6f1e6',
      webPreferences:{partition:first?undefined:full?'persist:telemono-full-'+createHash('sha256').update(target).digest('hex'):pi?'persist:project8443-pi':undefined,sandbox:true,contextIsolation:true,nodeIntegration:false,preload:join(import.meta.dirname,first?'settings.cjs':pi&&!full?'core-preload.cjs':'preload.cjs'),backgroundThrottling:true}})
    win.removeMenu()
    win.on('close',e=>{if(!quitting){e.preventDefault();win.hide()}})
    win.on('page-title-updated',e=>e.preventDefault())
    const wc=win.webContents
    wc.on('dom-ready',async()=>{
      if(current && new URL(wc.getURL()).origin===current)await wc.insertCSS(await styles).catch(()=>{})
    })
    openSettings=setup(win,first,smoke,history,()=>({target,coreId:pi&&!first&&hostLabel.startsWith('core:')?hostLabel.slice(5):null,historyError,host:first?null:host,current:first?'首次使用，请选择在哪里运行助手。':(pi?target:'Windows 本机')+' · '+status}),switchHost)
    const splash=win.loadFile(first?settingsPath:join(import.meta.dirname,'start.html')).catch(()=>{})
    wc.on('before-input-event',(event,key)=>{
      if(key.type!=='keyDown'||key.isComposing||!key.control||key.alt||key.meta)return
      if(key.code==='Comma'){e.preventDefault();openSettings();return}
      if(key.shift && key.code==='KeyT'){
        event.preventDefault()
        if(!key.isAutoRepeat)pin()
      }else if(['Equal','Minus','Digit0','NumpadAdd','NumpadSubtract','Numpad0'].includes(key.code)){
        event.preventDefault()
        const step=['Minus','NumpadSubtract'].includes(key.code)?-1:1
        wc.setZoomFactor(key.code.endsWith('0')?1:Math.max(.7,Math.min(1.6,(Math.round(wc.getZoomFactor()*10)+step)/10)))
      }
    })
    wc.on('context-menu',(_,p)=>{
      const items=p.isEditable?[{role:'undo',label:'撤销'},{role:'redo',label:'重做'},{type:'separator'},
        {role:'cut',label:'剪切'},{role:'copy',label:'复制'},{role:'paste',label:'粘贴'},{role:'selectAll',label:'全选'}]:
        p.selectionText?[{role:'copy',label:'复制'}]:[]
      if(items.length)Menu.buildFromTemplate(items).popup({window:win})
    })
    wc.setWindowOpenHandler(()=>({action:'deny'}))
    wc.on('will-navigate',e=>e.preventDefault())
    wc.on('will-redirect',(e,url)=>{if(new URL(url).origin!==current)e.preventDefault()})
    wc.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false))
    wc.on('render-process-gone',()=>{loaded=undefined})
    ipcMain.on('archive:page',(event,page)=>{
      if(!quitting&&current&&event.sender===wc&&event.senderFrame===wc.mainFrame&&event.senderFrame?.origin===current&&Array.isArray(page?.items)&&page.items.length<=128){
        savePage({sessionId:page.sessionId,items:page.items})
      }
    })
    const notices=taskNotices({
      focused:()=>smoke||quitting||win.isDestroyed()||win.isFocused(),
      notify:()=>new Notification({title:'Telemono',body:'后台任务有新进展，点击查看。',icon}),
      open:()=>{
        if(quitting||wc.isDestroyed())return
        show()
        if(pi&&!full)wc.send('core:event','open-tasks')
        else wc.send('telemono:open-tasks')
      }
    })
    win.on('focus',notices.clear)
    app.on('before-quit',notices.clear)
    ipcMain.on('task-snapshot',(e,ids)=>{
      if(e.sender!==wc||e.senderFrame!==wc.mainFrame||!current||e.senderFrame?.origin!==current)return
      if(Array.isArray(ids)&&ids.length<=4096&&ids.every(id=>typeof id==='string'&&id.length<=256))notices.sync(ids)
    })
    ipcMain.on('task-update',e=>{
      if(smoke || e.sender!==wc || !current || e.senderFrame?.origin!==current || win.isFocused() || Date.now()-lastNotice<3000)return
      lastNotice=Date.now()
      const note=new Notification({title:'Telemono',body:'有任务更新，点击查看。',icon})
      note.on('click',show)
      note.show()
    })
    if(!smoke){
      if(app.isPackaged){
        const shortcut=join(app.getPath('appData'),'Microsoft/Windows/Start Menu/Programs/Telemono.lnk')
        shell.writeShortcutLink(shortcut,'update',{target:process.execPath,appUserModelId:id})
      }
      tray=new Tray(icon)
      tray.setToolTip('Telemono')
      tray.on('click',show)
      globalShortcut.register('Ctrl+Alt+L',show)
      menu()
      if(!process.argv.includes('--hidden'))show()
    }
    if(first){
      status='选择工作空间'
      menu()
      await splash
      if(smoke){
        const wait=()=>new Promise(resolve=>setTimeout(resolve,100))
        for(let i=0;i<40;i++){
          if(await wc.executeJavaScript("!!document.getElementById('address').value"))break
          await wait()
        }
        if(!await wc.executeJavaScript("document.getElementById('current').textContent.includes('首次使用')"))return app.exit(6)
        for(let i=0;i<12;i++){
          await wait()
          const shot=await wc.capturePage().catch(()=>null)
          if(shot&&!shot.isEmpty()){
            await writeFile(join(smoke,'setup.png'),shot.resize({width:740}).toPNG())
            break
          }
        }
        await wc.executeJavaScript("const m=document.getElementById('mode');m.value='full';m.dispatchEvent(new Event('change'));document.getElementById('address').value='-invalid';document.getElementById('check').click()")
        await wait()
        const ok=await wc.executeJavaScript("document.getElementById('result').textContent.includes('用户名') && document.getElementById('apply').disabled")
        return app.exit(ok?0:7)
      }
      return
    }
    const state=msg=>{
      if(status===msg)return
      status=msg
      menu()
      win.setTitle('Telemono · '+msg)
      if(wc.getURL().endsWith('/start.html'))void wc.executeJavaScript('document.querySelector("p").textContent='+JSON.stringify(msg)).catch(()=>{})
    }
    let node=process.env.TELEMONO_NODE || process.env.LIUSHENG_NODE || 'node.exe'
    if(!pi && app.isPackaged && !smoke){
      const local=JSON.parse(await readFile(join(process.resourcesPath,'local.json'),'utf8'))
      process.env.PERSONAL_AGENT_CONFIG=local.config
      node=local.node
    }
    let poll
    if(full){
      tunnel=piTunnel(wc.session,smoke?process.env.TELEMONO_FULL_TEST:null,()=>{
        latency=undefined
        if(!quitting)state('连接中断，正在重连')
      },(path,ms,coreId)=>{
        bindHost(coreId)
        if(quitting||wc.isDestroyed())return
        route=path
        latency=ms
        if(loaded){
          state(path+' · 已连接')
          wc.send('telemono:transport-ready')
        }
      },target)
      poll=tunnel.poll
    }else if(pi){
      const source=join(import.meta.dirname,'core.html')
      await splash
      await win.loadFile(source)
      const url=wc.getURL()
      let sessionId,repairing=false,generation=0
      const context=()=>quitting?null:{host:hostLabel,session:sessionId,generation}
      async function syncHistory(){
        if(!history||repairing||!sessionId||quitting)return
        const gen=generation
        repairing=true
        try{
          await repairArchive(history,hostLabel,sessionId,after=>tunnel.call('history',{after}),()=>!quitting&&generation===gen)
        }catch{ /* The next successful heartbeat retries from committed ranges. */ }
        finally{repairing=false}
      }
      ipcMain.handle('core:call',async(event,method,params)=>{
        if(event.sender!==wc||event.senderFrame!==wc.mainFrame||event.senderFrame.url!==url)throw Error('Unknown caller')
        if(method!=='history')return tunnel.call(method,params)
        const request={...context(),cursor:params?.after}
        const result=await checkedHistory(request,context,after=>tunnel.call('history',{after}))
        if(quitting||generation!==request.generation||hostLabel!==request.host||sessionId!==request.session)
          throw Error('Stale history')
        savePage(result)
        return result
      })
      const test=verifyPi && process.env.P8443_FIXTURE==='1'
      const fixture=test?{home:smoke,node:process.env.P8443_NODE,bridge:process.env.P8443_BRIDGE}:null
      let verified=false,backend
      const connectCore=()=>coreLink((type,value)=>{
        if(quitting||wc.isDestroyed())return
        if(type==='identity'){bindHost(value);return}
        if(type==='route'){route=value;return}
        if(type==='backend'){backend=value;return}
        if(type==='page'){if(value.reset||sessionId!==value.sessionId)generation++;sessionId=value.sessionId;savePage(value)}
        if(type==='offline')generation++
        if(type==='online')void syncHistory()
        wc.send('core:event',type,value)
        if(type==='tasks')notices.sync(value.tasks.filter(t=>t.unread).map(t=>t.id))
        if(type==='offline'){
          latency=undefined
          state(value?'连接已暂停，请检查主机身份和版本':'Core 连接中断，正在重试')
        }
        if(type==='online'){
          latency=value
          state(route?route+' · 已连接':'Core 已连接')
          menu()
          if(verifyPi&&!verified){
            verified=true
            void verify().catch(async error=>{
              if(test&&error.message.startsWith('Missing share phase'))await writeFile(join(smoke,'share-phase.txt'),error.message)
              app.exit(4)
            })
          }
        }
      },fixture,target)
      tunnel=connectCore()
      wc.on('render-process-gone',()=>{
        if(quitting||smoke)return
        generation++
        tunnel.close()
        setTimeout(async()=>{
          if(quitting||wc.isDestroyed())return
          await win.loadFile(source)
          if(!quitting)tunnel=connectCore()
        },1000)
      })
      async function verify(){
        const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
        await wait(300)
        if(!await wc.executeJavaScript("document.body.dataset.ready==='true' && location.protocol==='file:' && !!window.p8443"))throw Error()
        if(test){
          const child=openSettings()
          await new Promise(resolve=>child.webContents.once('did-finish-load',resolve))
          for(let i=0;i<30;i++){
            if(await child.webContents.executeJavaScript("document.getElementById('address').value==='lbzpi@lbzpi'"))break
            await wait(100)
          }
          if(!await child.webContents.executeJavaScript("document.getElementById('mode').value==='pi' && !!document.getElementById('address').value"))throw Error()
          if(process.env.TELEMONO_SHARE_TEST==='1'){
            const run=code=>child.webContents.executeJavaScript(code)
            async function phase(name){
              for(let i=0;i<90;i++){
                if(await run("document.getElementById('receipt').dataset.phase==="+JSON.stringify(name)))return
                await wait(100)
              }
              throw Error('Missing share phase '+name+' '+await run("document.getElementById('receipt').dataset.phase"))
            }
            await phase('idle')
            const click=()=>run("document.getElementById('share').click()")
            await click()
            await phase('ready')
            await writeFile(join(smoke,'share.png'),(await child.webContents.capturePage()).resize({width:380}).toPNG())
            await click()
            await phase('idle')
            await click()
            await phase('ready')
            await wc.executeJavaScript("input.value='CHECK_SHARED_FOLDER';input.dispatchEvent(new Event('input'));document.querySelector('form').requestSubmit()")
            await phase('done')
            for(let i=0;i<60;i++){
              if(await wc.executeJavaScript("document.querySelector('#feed .assistant')?.textContent==='SHARED_OK'")){
                await writeFile(join(smoke,'pi-check.json'),JSON.stringify({test:true,backend,shared:true}))
                tunnel.close()
                return app.exit(0)
              }
              await wait(150)
            }
            throw Error('Missing device reply')
          }
          child.close()
          const handoff=process.env.TELEMONO_HANDOFF==='1'
          const expected=handoff?['紧接着问','收到后续消息。','再聊别的','换个话题继续。']:['再聊别的','换个话题继续。']
          const matches=(view,selector,values)=>view.executeJavaScript(
            "JSON.stringify(Array.from(document.querySelectorAll("+JSON.stringify(selector)+"),n=>n.textContent).slice(-"+values.length+"))==="+JSON.stringify(JSON.stringify(values)))
          if(handoff&&!await matches(wc,'#feed p',expected.slice(0,2)))return app.exit(10)
          await wc.executeJavaScript("input.value='再聊别的';input.dispatchEvent(new Event('input'));document.querySelector('form').requestSubmit()")
          for(let i=0;i<60;i++){
            if(await matches(wc,'#feed p',expected))break
            await wait(250)
          }
          if(!await matches(wc,'#feed p',expected))throw Error()
          if(!handoff&&!await wc.executeJavaScript("document.querySelectorAll('#feed .user').length===1"))throw Error()
          await wc.capturePage()
          await wait(450)
          if(historyError||!history.sessions().some(s=>s.count>=2&&s.host.startsWith('core:')&&s.label===target))return app.exit(8)
          const reader=openSettings()
          await new Promise(resolve=>reader.webContents.once('did-finish-load',resolve))
          await reader.webContents.executeJavaScript("document.getElementById('library').click()")
          for(let i=0;i<40;i++){
            if(await matches(reader.webContents,'#rows article p',expected))break
            await wait(100)
          }
          if(!await matches(reader.webContents,'#rows article p',expected))return app.exit(9)
          reader.close()
          await writeFile(join(smoke,'ui.png'),(await wc.capturePage()).resize({width:850}).toPNG())
        }
        await writeFile(join(smoke,'pi-check.json'),JSON.stringify({ready:true,backend,route,localUI:true,latency,test}))
        tunnel.close()
        app.exit(0)
      }
      return
    }else{
      const config=await loadDeployment()
      if(smoke && config.dshHome!==smoke)throw Error()
      poll=monitor(config,node)
    }
    let wait=350
    async function verifyReconnect(){
      const session=`(async()=>{
        const method='personal/main'
        const result=await fetch('/api/'+method,{method:'POST',headers:{'content-type':'application/json'},
          body:JSON.stringify({type:'client-request',rpcId:crypto.randomUUID(),method,payload:{args:{}}})})
        return (await result.json()).result.value.sessionId
      })()`
      const before=await wc.executeJavaScript(session)
      const page=await wc.executeJavaScript("document.querySelector('[data-composer-input]').focus();performance.timeOrigin")
      await wc.insertText('本地未发送草稿')
      const cut=performance.now()
      tunnel.interruptTestTransport()
      await new Promise(resolve=>setTimeout(resolve,900))
      for(let i=0;i<80;i++){
        await new Promise(resolve=>setTimeout(resolve,150))
        const ready=await wc.executeJavaScript("!!document.querySelector('.pa-presence[data-ready=true]')")
        if(!ready)continue
        const intact=await wc.executeJavaScript("document.querySelector('[data-composer-input]')?.innerText.includes('本地未发送草稿') && performance.timeOrigin==="+page)
        if(!intact||!before)throw Error('Draft or session lost')
        const after=await wc.executeJavaScript(session).catch(()=>null)
        if(!after)continue
        if(before!==after)throw Error('Session changed')
        return Math.round(performance.now()-cut)
      }
      throw Error('No recovery')
    }
    async function tick(){
      if(quitting)return
      try{
        const service=await poll(!loaded)
        if(full){latency=service.latency;route=service.route}
        if(quitting)return
        if(!service)state('等待本地服务')
        else {
          if(loaded!==service.pid){
            current=new URL(service.url).origin
            await splash
            await wc.loadURL(service.url)
            if(prefs?.zoom>=.7 && prefs.zoom<=1.6)wc.setZoomFactor(prefs.zoom)
            loaded=service.pid
          }
          state(full?route+' · 已连接':'已连接')
          wait=350
          if(smoke && await wc.executeJavaScript("!document.querySelector('[data-dsh-boot]') && !!document.querySelector('.pa-presence[data-ready=true]') && !!document.querySelector('[data-chat-flow]')")){
            const readyMs=Math.round(performance.now()-started)
            await wc.capturePage()
            await new Promise(resolve=>setTimeout(resolve,1200))
            await wc.executeJavaScript("document.querySelector('.pa-library [aria-label=搜索对话]').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}))")
            await new Promise(resolve=>setTimeout(resolve,1250))
            const tooltip=await wc.executeJavaScript("document.getElementById('ls-tip')?.textContent.includes('搜索对话') && getComputedStyle(document.querySelector('.pa-library')).transitionDuration==='0s'")
            await wc.capturePage()
            await new Promise(resolve=>setTimeout(resolve,400))
            const snapshot=await wc.capturePage()
            await writeFile(join(smoke,'design-preview/desktop.png'),snapshot.resize({width:1100}).toPNG())
            const recoveryMs=full?await verifyReconnect().catch(()=>null):undefined
            if(full&&!recoveryMs)return app.exit(5)
            if(!full&&(historyError||!history.sessions().some(s=>s.count>=2)))return app.exit(8)
            await writeFile(join(smoke,'desktop-metrics.json'),JSON.stringify({readyMs,tooltip,route,latency,recoveryMs,throttled:wc.getBackgroundThrottling()}))
            win.close()
            if(!win.isDestroyed() && !win.isVisible())return app.exit(0)
          }
        }
      }catch{latency=undefined;tray?.setToolTip("Telemono · 连接失败");state(pi?'远程连接失败，正在重试。请确认 Core 已启用 --ui':'连接失败，请检查服务和端口')}
      if(!quitting)setTimeout(tick,smoke?250:loaded&&(!full||latency!=null)?5000:wait)
      wait=Math.min(5000,wait*1.6)
    }
    await tick()
  }
  if(smoke)setTimeout(()=>app.exit(2),90000)
  start().catch(async()=>{
    if(smoke || !win)return app.exit(3)
    status='请检查个人实例配置'
    win.setTitle(status)
    menu()
    await win.loadFile(join(import.meta.dirname,'start.html'))
    await win.webContents.executeJavaScript("document.querySelector('p').textContent='无法读取个人实例配置，请检查安装路径后重启Telemono。'")
  })
}



