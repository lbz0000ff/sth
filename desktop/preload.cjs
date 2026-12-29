const {ipcRenderer}=require('electron')
if(location.protocol==='http:' && location.hostname==='127.0.0.1'){
  window.addEventListener('telemono:history',event=>ipcRenderer.send('archive:page',event.detail))
  function archiveReady(){
    document.documentElement.setAttribute('data-telemono-archive','')
    window.dispatchEvent(new Event('telemono:archive-ready'))
  }
  ipcRenderer.on('telemono:transport-ready',()=>window.dispatchEvent(new Event('telemono:transport-ready')))
  // Watch the notice only, never the conversation's streaming text.
  let previous,nav,structured=false
  ipcRenderer.on('telemono:open-tasks',()=>window.dispatchEvent(new Event('telemono:open-tasks')))
  window.addEventListener('telemono:unread',event=>{
    if(!Array.isArray(event.detail))return
    structured=true
    notices.disconnect()
    attach.disconnect()
    ipcRenderer.send('task-snapshot',event.detail)
  })
  function readNotice(){
    if(structured)return
    const value=nav.querySelector('.pa-glance-open')?.textContent || ''
    if(value && previous!==undefined && value!==previous)ipcRenderer.send('task-update')
    previous=value
  }
  const notices=new MutationObserver(readNotice)
  const attach=new MutationObserver(bind)
  function bind(){
    nav=document.querySelector('.pa-home-nav')
    if(!nav)return
    attach.disconnect()
    readNotice()
    notices.observe(nav,{childList:true,subtree:true,characterData:true})
  }
  function track(){
    if(structured)return
    notices.disconnect()
    attach.disconnect()
    previous=undefined
    if(document.documentElement.dataset.personalView!=='chat')return
    attach.observe(document.body,{childList:true,subtree:true})
    bind()
  }
  window.addEventListener('DOMContentLoaded',()=>{
    new MutationObserver(track).observe(document.documentElement,{attributes:true,attributeFilter:['data-personal-view']})
    track()
  },{once:true})

  if(document.documentElement)archiveReady()
  else addEventListener('DOMContentLoaded',archiveReady,{once:true})

  const tip=document.createElement('div')
  tip.id='ls-tip'
  tip.setAttribute('aria-hidden','true')
  let timer,active,title
  function dismiss(){
    clearTimeout(timer)
    tip.remove()
    if(active && title)active.title=title
    active=null
  }
  function hint(event){
    const button=event.target.closest?.('.pa-library[data-rail] button[aria-label]')
    if(!button || button===active)return
    dismiss()
    active=button
    title=button.title
    button.removeAttribute('title')
    timer=setTimeout(()=>{
      if(!button.isConnected)return dismiss()
      const box=button.getBoundingClientRect()
      const key=button.querySelector('kbd')?.textContent
      tip.textContent=button.getAttribute('aria-label')+(key?'    '+key:'')
      tip.style.left=box.right+15+'px'
      tip.style.top=Math.round(box.top+box.height/2-17)+'px'
      document.body.append(tip)
    },event.type==='focusin'?0:260)
  }
  for(const type of ['focusin','pointerover'])document.addEventListener(type,hint)
  document.addEventListener('pointerout',e=>{if(active && !active.contains(e.relatedTarget))dismiss()})
  for(const type of ['pointerdown','focusout','keydown','scroll','blur','resize'])window.addEventListener(type,dismiss,true)
}

if(location.protocol==='file:')addEventListener('DOMContentLoaded',()=>{
  for(const button of document.querySelectorAll('#settings,#configure'))button.onclick=()=>ipcRenderer.send('open-settings')
})
