const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('settings',{call:(action,data)=>ipcRenderer.invoke('desktop:settings',action,data)})
