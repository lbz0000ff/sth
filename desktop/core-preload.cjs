const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('p8443',{
  listen(fn){ipcRenderer.on('core:event',(_,type,value)=>fn(type,value))},
  call(method,params){return ipcRenderer.invoke('core:call',method,params)}
})

if(location.protocol==='file:')addEventListener('DOMContentLoaded',()=>{
  for(const button of document.querySelectorAll('#settings,#configure'))button.onclick=()=>ipcRenderer.send('open-settings')
})
