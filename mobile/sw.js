async function offline(){
  const name='telemono.history.v2'
  const main=document.querySelector('main')
  try{
    if(localStorage.getItem(name)!=='on')return legacy()
    const clear=document.createElement('button')
    clear.textContent='删除并关闭离线记录'
    const select=document.createElement('select')
    select.setAttribute('aria-label','选择本机会话')
    select.style.maxWidth='100%'
    const rows=document.createElement('section')
    const more=document.createElement('button')
    more.textContent='加载更早的消息'
    more.hidden=true
    main.append(clear,select,rows,more)
    let version=0
    function reset(){version++;main.replaceChildren()}
    window.addEventListener('storage',event=>{if(!event.key||event.key===name)reset()})
    clear.onclick=()=>{
      localStorage.removeItem(name)
      reset()
      const deletion=indexedDB.deleteDatabase(name)
      deletion.onerror=()=>main.textContent='删除失败，请清除站点数据。'
    }
    function query(store,read){
      return new Promise((resolve,reject)=>{
        const open=indexedDB.open(name)
        open.onupgradeneeded=()=>open.transaction.abort()
        open.onerror=reject
        open.onsuccess=()=>{
          const db=open.result
          try{
            const req=read(db.transaction(store).objectStore(store))
            req.onerror=reject
            const result=[]
            req.onsuccess=()=>{
              if(store==='sessions')return resolve(req.result)
              if(!req.result||result.length===51)return resolve(result)
              result.push(req.result.value)
              req.result.continue()
            }
          }catch(e){reject(e)}finally{db.close()}
        }
      })
    }
    const sessions=await query('sessions',s=>s.getAll())
    for(const s of sessions.sort((a,b)=>b.updated-a.updated)){
      const label=s.scope?'主机 '+s.scope.slice(0,8):'旧版记录'
      select.add(new Option(label+' · '+new Date(s.updated).toLocaleString()+' · '+(s.original||s.sessionId),s.sessionId))
    }
    let before
    async function page(){
      const current=++version
      const id=select.value
      more.hidden=true
      const range=IDBKeyRange.bound([id,0],[id,before],false,true)
      const batch=await query('messages',s=>s.openCursor(range,'prev'))
      if(version!==current)return
      for(const row of batch.slice(0,50)){
        const p=document.createElement('p')
        p.textContent=(row.role==='user'?'我  ':'Telemono  ')+row.text
        rows.append(p)
        before=row.seq
      }
      more.hidden=batch.length<=50
    }
    function failed(){rows.textContent='无法读取本机历史。'}
    select.onchange=()=>{before=Infinity;rows.replaceChildren();page().catch(failed)}
    more.onclick=()=>page().catch(failed)
    if(sessions.length)select.onchange()
  }catch{main.append('暂无可读取的本机历史。')}
}
function legacy(){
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
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Telemono</title><style>body{background:#f6f1e6;color:#493729;margin:8vh auto;padding:0 6vw;max-width:42rem;font:16px/1.7 system-ui}h1{font-size:24px}main{white-space:pre-wrap;overflow-wrap:anywhere}main p{padding:14px;border-radius:16px;background:#fffaf4}[hidden]{display:none}button,a{display:block;color:#964226;padding:12px 0;border:none;background:none;font-size:16px}</style><h1>暂时连不上Telemono</h1>请检查主机和私网连接。<a href="/">重新连接</a><main></main><script>('+offline.toString()+')()</script>',
    {headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}})))
})
