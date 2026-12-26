const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('p8443',{
  listen(fn){ipcRenderer.on('core:event',(_,type,value)=>fn(type,value))},
  call(method,params){return ipcRenderer.invoke('core:call',method,params)}
})
