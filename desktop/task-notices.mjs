// Only opaque unread IDs enter this tracker. The initial snapshot establishes
// a baseline. Keep it across transport outages, including renderer reloads.
export function taskNotices({notify,focused,open,delay=350}){
  let previous,timer,current
  const pending=new Set(),shown=new Set()
  function close(){
    const note=current
    current=undefined
    shown.clear()
    note?.close()
  }
  function clear(){
    clearTimeout(timer)
    timer=undefined
    pending.clear()
    close()
  }
  function flush(){
    timer=undefined
    if(focused()||!pending.size)return clear()
    const batch=[...shown,...pending]
    pending.clear()
    close()
    for(const id of batch)shown.add(id)
    try{
      const note=current=notify()
      note.on('click',()=>{
        if(note!==current)return
        clear()
        open()
      })
      note.on('close',()=>{
        if(note===current){current=undefined;shown.clear()}
      })
      note.show()
    }catch{close()}
  }
  function sync(ids){
    const next=new Set(ids)
    if(previous&&!focused())for(const id of next)if(!previous.has(id))pending.add(id)
    previous=next
    if(focused()||!next.size)return clear()
    for(const list of [pending,shown])for(const id of list)if(!next.has(id))list.delete(id)
    if(!shown.size)close()
    if(!pending.size){clearTimeout(timer);timer=undefined}
    else timer??=setTimeout(flush,delay)
  }
  return {sync,clear}
}
