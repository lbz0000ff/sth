const key='telemono.history.v2'
const form=document.querySelector('form'),code=form.elements.code
const enabled=document.querySelector('#remember'),button=form.querySelector('button')
const notice=document.querySelector('#notice')
try{enabled.checked=localStorage.getItem(key)==='on'}catch{enabled.disabled=true}
enabled.onchange=()=>{
  try{
    localStorage.setItem(key,enabled.checked?'on':'off')
    if(!enabled.checked){
      const deletion=indexedDB.deleteDatabase(key)
      deletion.onerror=()=>notice.textContent='删除失败，请清除站点数据。'
    }
    localStorage.removeItem('ls.offline.v1.data')
    localStorage.removeItem('ls.offline.v1')
  }catch{
    enabled.checked=false
    notice.textContent='本机存储不可用，无法更改离线设置。'
  }
}
code.oninput=()=>{
  notice.textContent=''
  code.removeAttribute('aria-invalid')
}
function correction(message){
  notice.textContent=message
  code.setAttribute('aria-invalid','true')
  code.select()
}
form.onsubmit=async event=>{
  event.preventDefault()
  if(button.disabled)return
  const value=code.value.replace(/[\s-]/g,'').toLowerCase()
  if(!/^[0-9a-f]{12}$/.test(value))return correction('请核对配对码，共 12 位数字或字母 A–F。')
  button.disabled=true
  code.readOnly=true
  button.textContent='正在连接…'
  notice.textContent=''
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),10000)
  try{
    const result=await fetch(form.action,{method:'POST',body:new URLSearchParams({code:value}),
      redirect:'manual',signal:controller.signal,cache:'no-store'})
    if(result.type==='opaqueredirect'){
      code.value=''
      location.replace('/')
      return
    }
    if(result.status===403)return correction('配对码有误或已过期，请在主机按回车换码。')
    notice.textContent='主机暂不可用，请稍后再试。'
  }catch{
    notice.textContent='未能确认连接，请检查网络后刷新。'
  }finally{
    clearTimeout(timer)
    button.disabled=false
    code.readOnly=false
    button.textContent='连接这台设备'
  }
}
