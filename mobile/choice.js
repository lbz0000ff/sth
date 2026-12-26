const key='ls.offline.v1'
const options=document.createElement('label')
options.style='display:block;margin:16px 0;font-size:14px'
const enabled=document.createElement('input')
enabled.type='checkbox'
enabled.style='width:auto;display:inline;margin-right:8px'
options.append(enabled,'仅在本机保存最近 12 条可见消息的纯文本（未加密，24 小时内可查看）。撤销连接无法远程删除副本。')
document.querySelector('form').after(options)
try{
  enabled.checked=localStorage.getItem(key)==='on'
  enabled.onchange=()=>{
    localStorage.setItem(key,enabled.checked?'on':'off')
    if(!enabled.checked)localStorage.removeItem(key+'.data')
  }
}catch{enabled.disabled=true}

