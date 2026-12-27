// Observe already retained DSH bindings only. Never load another session, extend
// its lifetime or copy transient model chunks, tool parameters or reasoning.
export function observeHistory(sessions,write){
  const watched=new Map()
  function watch(sessionId,source){
    let revision
    function publish(){
      const state=source.getSnapshot()
      if(state.revision===revision)return
      const change=state.change
      const entries=revision+1!==state.revision?state.entries:
        change.kind==='settle-assistant'?(change.entry?[change.entry]:[]):change.entries
      revision=state.revision
      const items=[]
      for(const entry of entries){
        if(entry.type!=='event')continue
        const {type,seq,data,time}=entry.event
        const user=type==='user/message'&&data.source?.kind==='user'
        if(!user&&type!=='assistant/message')continue
        const blocks=user?data.content:data.message?.content
        if(!Array.isArray(blocks))continue
        const text=blocks.map(b=>b.type==='text'?b.text:b.type==='image'?'[图片]':b.type==='file'?'[附件]':'').join('')
        if(text)items.push({seq,role:user?'user':'assistant',text,time})
      }
      for(let i=0;i<items.length;i+=128)write({sessionId,items:items.slice(i,i+128)})
    }
    const stop=source.subscribe(publish)
    publish()
    return {source,stop}
  }
  function reconcile(){
    const byId=sessions.list.getSnapshot().byId
    for(const [id,record] of watched){
      if(record.source!==sessions.binding(id)?.eventSource){record.stop();watched.delete(id)}
    }
    for(const id of Object.keys(byId)){
      if(watched.has(id))continue
      const source=sessions.binding(id)?.eventSource
      if(source)watched.set(id,watch(id,source))
    }
  }
  const unsubscribe=sessions.list.subscribe(reconcile)
  reconcile()
  return ()=>{unsubscribe();for(const record of watched.values())record.stop();watched.clear()}
}
