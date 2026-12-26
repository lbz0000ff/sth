function offline(){
  const key='ls.offline.v1.data'
  const list=document.querySelector('main')
  try{
    const saved=JSON.parse(localStorage.getItem(key))
    if(!saved)return
    if(Date.now()-saved.time>86400000||localStorage.getItem('ls.offline.v1')!=='on'){
      localStorage.removeItem(key)
      return
    }
    const clear=document.createElement('button')
    clear.textContent='删除并关闭离线记录'
    clear.onclick=()=>{
      localStorage.removeItem(key)
      localStorage.removeItem('ls.offline.v1')
      list.replaceChildren()
    }
    list.append('本机只读副本 · '+new Date(saved.time).toLocaleString(),clear)
    for(const row of saved.items){
      const p=document.createElement('p')
      p.textContent=(row.user?'我  ':'Telemono  ')+row.text
      list.append(p)
    }
  }catch{}
}
self.addEventListener('fetch',event=>{
  const req=event.request
  if(req.mode!=='navigate'||req.method!=='GET'||new URL(req.url).pathname!=='/')return
  event.respondWith(fetch(req).catch(()=>new Response(
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Telemono</title><style>body{background:#f6f1e6;color:#493729;margin:8vh auto;padding:0 6vw;max-width:42rem;font:16px/1.7 system-ui}h1{font-size:24px}main{white-space:pre-wrap;overflow-wrap:anywhere}main p{padding:14px;border-radius:16px;background:#fffaf4}button,a{display:block;color:#964226;padding:12px 0;border:none;background:none;font-size:16px}</style><h1>暂时连不上Telemono</h1>请检查主机和私网连接。<a href="/">重新连接</a><main></main><script>('+offline.toString()+')()</script>',
    {headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}})))
})
