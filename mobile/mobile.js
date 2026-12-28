if('serviceWorker' in navigator)navigator.serviceWorker.register('/ls/sw.js',{scope:'/'}).catch(()=>{})
const scope=document.currentScript?.dataset.historyScope||''
let changed=false
const banner=document.createElement('div')
banner.id='ls-offline'
banner.role='status'
let pending, timer, failures=0, generation=0
function warn(message){
  banner.textContent=message
  document.body.append(banner)
}
function schedule(){
  clearTimeout(timer)
  if(document.hidden||!navigator.onLine)return
  timer=setTimeout(check,failures?Math.min(30000,1000*2**Math.min(failures,5)):60000)
}
async function check(){
  if(changed)return
  if(!navigator.onLine)return warn('网络已断开 · 请保留当前页面')
  if(pending||document.hidden)return
  const current=generation
  const controller=pending=new AbortController()
  const timeout=setTimeout(()=>controller.abort(),6000)
  try{
    const r=await fetch('/ls/status',{signal:controller.signal,cache:'no-store'})
    if(current!==generation)return
    if([401,403].includes(r.status)){
      warn('连接授权已失效 · 请保存草稿后重新配对')
      clearTimeout(timer)
      return
    }
    if(!r.ok)throw Error()
    const status=await r.json()
    if(!status.id)throw Error()
    if(current!==generation)return
    if((status.archiveScope||'')!==scope){
      changed=true
      clearTimeout(timer)
      warn('主机已更换 · 请保存草稿后刷新页面')
      return
    }
    if(failures||banner.isConnected)window.dispatchEvent(new Event('telemono:transport-ready'))
    failures=0
    banner.remove()
    schedule()
  }catch{
    if(current!==generation)return
    failures++
    warn('暂时连不上主机 · 正在重试')
    schedule()
  }finally{
    clearTimeout(timeout)
    if(pending===controller)pending=null
  }
}
function pause(){
  generation++
  clearTimeout(timer)
  pending?.abort()
  pending=null
}
window.addEventListener('offline',()=>{pause();if(!changed)warn('网络已断开 · 请保留当前页面')})
for(const event of ['online','pageshow'])window.addEventListener(event,check)
document.addEventListener('visibilitychange',()=>document.hidden?pause():check())


const cacheKey='telemono.history.v2'
function enabled(){try{return !changed&&localStorage.getItem(cacheKey)==='on'}catch{return false}}
function unavailable(){warn('本机历史未能保存，请检查设备空间和站点存储权限。')}
function saveHistory({detail:{sessionId,items}}){
  if(!enabled())return
  const original=sessionId
  if(scope)sessionId=JSON.stringify([scope,sessionId])
  const open=indexedDB.open(cacheKey,1)
  open.onupgradeneeded=()=>{
    open.result.createObjectStore('messages',{keyPath:['sessionId','seq']})
    open.result.createObjectStore('sessions',{keyPath:'sessionId'})
  }
  open.onerror=unavailable
  open.onsuccess=()=>{
    const db=open.result
    try{
      if(!enabled())return
      const tx=db.transaction(['messages','sessions'],'readwrite')
      tx.onabort=unavailable
      for(const {seq,text,role,time} of items)tx.objectStore('messages').put({sessionId,seq,text,role,time})
      tx.objectStore('sessions').put({sessionId,original,scope,updated:Date.now()})
    }catch{unavailable()}finally{db.close()}
  }
}
function enableArchive(){
  if(!enabled())return
  window.addEventListener('telemono:history',saveHistory)
  document.documentElement.setAttribute('data-telemono-archive','')
  window.dispatchEvent(new Event('telemono:archive-ready'))
}
window.addEventListener('storage',enableArchive)
enableArchive()
