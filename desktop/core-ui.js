const $=s=>document.querySelector(s)
const api=window.p8443,feed=$('#feed'),port=$('#scroll'),input=$('textarea'),hint=$('#hint')
let ready=false,start=0,session,pending,mode='chat',tasks=[],timer,searchVersion=0
let historyVersion=0
const update=()=>{$('#send').disabled=!ready||!!pending||!input.value.trim()}
function bubble(row){
  const p=document.createElement('p')
  p.className=row.role
  p.textContent=row.text
  return p
}
function page(data){
  const bottom=port.scrollHeight-port.scrollTop-port.clientHeight<60
  if(data.reset){
    historyVersion++
    feed.replaceChildren()
    start=data.start
    if(session&&session!==data.sessionId){pending=null;hint.textContent='主会话已切换，请核对草稿'}
    session=data.sessionId
  }
  for(const row of data.items){
    if(row.requestId&&row.requestId===pending?.id){
      pending.el.remove()
      pending=null
      hint.textContent='正在等待回复…'
    }
    feed.append(bubble(row))
  }
  if(data.turns.length)hint.textContent=data.turns.at(-1).reason==='error'?'主机未完成回复。打开连接设置检查模型，消息不会自动重发。':''
  $('#older').hidden=!start
  $('#empty').hidden=!!feed.childElementCount
  if(bottom||data.reset)port.scrollTop=port.scrollHeight
  update()
}
function showList(rows){
  $('section').replaceChildren(...rows.map(text=>{const p=document.createElement('p');p.textContent=text;return p}))
}
function panel(next){
  mode=next
  searchVersion++
  for(const b of document.querySelectorAll('nav button'))b.toggleAttribute('aria-current',b.id===mode)
  $('aside').hidden=mode==='chat'
  $('input').hidden=mode!=='search'
  $('strong').textContent=mode==='tasks'?'任务与提醒':'搜索对话'
  if(mode==='tasks')showList(tasks.length?tasks:['暂无任务和提醒'])
  if(mode==='search'){$('input').focus();search()}
}
function search(){
  clearTimeout(timer)
  const query=$('input').value.trim(),v=++searchVersion
  showList([])
  if(!query)return
  timer=setTimeout(async()=>{
    try{
      const {items}=await api.call('search',{query})
      if(v===searchVersion)showList(items.length?items.map(x=>x.snippet):['没有找到相关消息'])
    }catch{if(v===searchVersion)showList(['暂时无法搜索'])}
  },250)
}
$('input').oninput=search
for(const b of document.querySelectorAll('nav button'))b.onclick=()=>panel(b.id)
$('#close').onclick=()=>panel('chat')
$('#older').onclick=async()=>{
  const button=$('#older'),version=historyVersion
  button.disabled=true
  try{
    const result=await api.call('history',{after:Math.max(0,start-512)})
    if(version!==historyVersion||result.sessionId!==session)return
    const anchor=feed.firstElementChild
    const top=anchor?.getBoundingClientRect().top
    feed.prepend(...result.items.filter(x=>x.seq<start).map(bubble))
    start=result.start
    button.hidden=!start
    if(anchor)port.scrollTop+=anchor.getBoundingClientRect().top-top
  }catch{if(version===historyVersion)hint.textContent='暂时无法加载历史'}
  finally{button.disabled=false}
}
input.oninput=update
document.onkeydown=e=>{
  if(e.isComposing)return
  if(e.key==='Escape')panel('chat')
  if(e.ctrlKey&&e.shiftKey&&e.code==='KeyF'){e.preventDefault();panel('search')}
  if(e.target===input&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(!$('#send').disabled)$('form').requestSubmit()}
}
$('form').onsubmit=async e=>{
  e.preventDefault()
  if($('#send').disabled)return
  const text=input.value,id=crypto.randomUUID(),el=bubble({role:'user pending',text})
  pending={id,el}
  feed.append(el)
  $('#empty').hidden=true
  input.value=''
  input.focus()
  hint.textContent='正在提交…'
  port.scrollTop=port.scrollHeight
  update()
  try{
    const r=await api.call('prompt',{text,requestId:id})
    if(!r.accepted)throw Error()
    if(pending?.id===id)hint.textContent='主机已接收，等待回复…'
  }catch{
    if(pending?.id!==id)return
    pending=null
    el.remove()
    input.value=text+(input.value?'\n'+input.value:'')
    hint.textContent='未确认是否送达，请先核对历史。没有自动重发。'
    update()
  }
}
api.listen((type,value)=>{
  if(type==='open-tasks')panel('tasks')
  if(type==='page')page(value)
  if(type==='online'||type==='offline'){
    ready=type==='online'
    if(!ready)historyVersion++
    $('#link').textContent=ready?'精简会话 · '+value+' ms':
      value==='identity'?'主机身份异常，已停止重连，请核对连接设置':
      value==='incompatible'?'主机版本不兼容，已停止重连':'连接中断，正在重连…'
    document.body.dataset.ready=String(ready)
    update()
  }
  if(type==='tasks'){
    const states={completed:'已完成',failed:'失败',running:'进行中',starting:'启动中',cancelled:'已取消',interrupted:'已中断'}
    tasks=[...value.tasks.map(t=>t.label+' · '+(states[t.state]||t.state)+(t.preview?'\n'+t.preview:'')),...value.schedules.map(t=>t.title||t.label||'提醒')]
    if(mode==='tasks')panel('tasks')
  }
})
