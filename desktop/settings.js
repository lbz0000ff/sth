const $=id=>document.getElementById(id)
const call=window.settings.call
let initial,revision=0
function refresh(){
  revision++
  const local=$('mode').value==='local'
  $('remote').hidden=local
  $('description').textContent=$('mode').value==='pi'?'只有文字、搜索和任务摘要。要管理模型、插件或文件，请选择完整工作台。':'包含个人助手、模型设置、插件、文件和终端。'+(local?'按需启动本机服务。':'需要远程 Core 开启工作台。')
  $('apply').disabled=local?!initial.local:true
  $('apply').textContent=local&&initial.host==='local'?'返回本机工作台':'保存并打开'
  $('result').textContent=local?(initial.local?'本机配置可用。':'未找到本机配置。请通过 Install.cmd 安装并检查个人实例路径。'):''
  $('check').disabled=false
}
function data(){return {host:$('mode').value,target:$('address').value.trim()}}
$('check').onclick=async()=>{
  const id=++revision
  $('check').disabled=$('apply').disabled=true
  $('result').textContent='正在检查主机…'
  const r=await call('check',data()).catch(()=>({message:'检查失败，请稍后重试。'}))
  if(id!==revision)return
  $('result').textContent=r.message
  $('check').disabled=false
  $('apply').disabled=typeof r.web!=='boolean'||(data().host==='full'&&!r.web)
}
$('apply').onclick=async()=>{
  $('apply').disabled=true
  try{await call('save',data())}catch{$('result').textContent='保存失败，请检查连接设置。'}
  $('apply').disabled=false
}
let shareTimer,shareRevision=0,sharing=false
async function folder(action){
  clearTimeout(shareTimer)
  const revision=++shareRevision
  const button=$('share')
  if(action!=='share-status')button.disabled=true
  try{
    const result=await call(action)
    if(revision!==shareRevision)return
    sharing=result.active
    button.textContent=sharing?'撤销共享':'共享目录清单…'
    $('receipt').textContent=result.message||''
    $('receipt').dataset.phase=result.ready?'ready':result.done?'done':sharing?'connecting':'idle'
    if(sharing)shareTimer=setTimeout(()=>folder('share-status'),350)
  }catch{
    $('receipt').textContent='无法确认共享状态，请关闭设置停止共享。'
  }finally{if(revision===shareRevision)button.disabled=false}
}
$('share').onclick=()=>folder(sharing?'revoke':'share')
call('read').then(info=>{
  initial=info
  if(info.coreId){$('share').hidden=false;void folder('share-status')}
  if(info.historyError)$('warning').textContent='本机历史写入失败，请检查磁盘空间和系统密钥。'
  $('current').textContent=info.current
  $('mode').value=info.host|| (info.local?'local':'full')
  $('address').value=info.target
  $('mode').onchange=$('address').oninput=refresh
  refresh()
  if(!info.testing&&(info.host==='pi'||info.host==='full'))$('check').click()
})
let threads=[],cursor,reading=0,delay
$('history').onclose=()=>{reading++;clearTimeout(delay)}
$('dismiss').onclick=()=>$('history').close()
$('library').onclick=async()=>{
  const token=++reading
  clearTimeout(delay)
  $('rows').replaceChildren()
  $('threads').replaceChildren()
  $('earlier').hidden=true
  $('query').disabled=true
  $('summary').textContent='正在读取…'
  $('history').showModal()
  $('query').value=''
  try{
    const sessions=await call('sessions')
    if(token!==reading)return
    threads=sessions
    $('query').disabled=false
    $('threads').replaceChildren(...threads.map((s,i)=>new Option(
      (s.label?s.label+' · '+s.host.slice(5,13):s.host)+' · '+new Date(s.updated).toLocaleDateString()+' · '+s.count+' 条 · '+s.session.slice(0,8),i)))
    await showHistory()
  }catch{if(token===reading)$('summary').textContent='无法读取本机历史'}
}
async function showHistory(older=false){
  const token=++reading
  const thread=threads[$('threads').selectedIndex]
  const rows=$('rows'),box=$('records')
  $('earlier').disabled=true
  if(!older){rows.replaceChildren();cursor=undefined;$('earlier').hidden=true}
  if(!thread){$('summary').textContent='还没有保存的对话';return}
  $('summary').textContent='正在读取…'
  try{
    const result=await call('messages',{host:thread.host,session:thread.session,before:cursor,query:$('query').value})
    if(token!==reading)return
    const anchor=older&&rows.firstElementChild
    const top=anchor&&anchor.getBoundingClientRect().top
    rows.prepend(...result.items.map(row=>{
      const article=document.createElement('article'),label=document.createElement('small'),p=document.createElement('p')
      label.textContent=(row.role==='user'?'我':'助手')+(row.time?' · '+new Date(row.time).toLocaleString():'')
      p.textContent=row.text
      article.append(label,p)
      return article
    }))
    cursor=result.before
    $('earlier').hidden=cursor===undefined
    $('summary').textContent=rows.childElementCount?'已显示 '+rows.childElementCount+' 条':'没有匹配的消息'
    if(anchor)box.scrollTop+=anchor.getBoundingClientRect().top-top
    else box.scrollTop=box.scrollHeight
  }catch{if(token===reading)$('summary').textContent='读取失败，原记录仍保留。'}
  finally{if(token===reading)$('earlier').disabled=false}
}
$('earlier').onclick=()=>showHistory(true)
$('threads').onchange=()=>{clearTimeout(delay);showHistory()}
$('query').oninput=()=>{reading++;$('earlier').disabled=true;clearTimeout(delay);delay=setTimeout(()=>showHistory(),220)}
