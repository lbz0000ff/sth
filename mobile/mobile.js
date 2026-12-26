if('serviceWorker' in navigator)navigator.serviceWorker.register('/ls/sw.js',{scope:'/'}).catch(()=>{})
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
    if(!r.ok||!(await r.json()).id)throw Error()
    if(current!==generation)return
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
window.addEventListener('offline',()=>{pause();warn('网络已断开 · 请保留当前页面')})
for(const event of ['online','pageshow'])window.addEventListener(event,check)
document.addEventListener('visibilitychange',()=>document.hidden?pause():check())

const cacheKey='ls.offline.v1'
function snapshot(){
  try{
    if(localStorage.getItem(cacheKey)!=='on')return
    const main=document.querySelector('[data-conversation-variant="main"] [data-chat-flow]')
    if(!main||!document.querySelector('.pa-presence[data-ready=true]'))return
    const items=Array.from(main.querySelectorAll('[data-chat-flow-kind=user] [data-message-bubble],[data-chat-group-part=response]')).slice(-12)
      .map(el=>({user:el.hasAttribute('data-message-bubble'),text:el.textContent.trim().slice(0,1500)}))
    if(items.length)localStorage.setItem(cacheKey+'.data',JSON.stringify({time:Date.now(),items}))
  }catch{}
}
window.addEventListener('pagehide',snapshot)
document.addEventListener('visibilitychange',()=>{if(document.hidden)snapshot()})
setTimeout(snapshot,3500)
