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
call('read').then(info=>{
  initial=info
  $('current').textContent=info.current
  $('mode').value=info.host|| (info.local?'local':'full')
  $('address').value=info.target
  $('mode').onchange=$('address').oninput=refresh
  refresh()
  if(!info.testing&&(info.host==='pi'||info.host==='full'))$('check').click()
})
