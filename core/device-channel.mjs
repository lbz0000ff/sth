import {randomUUID} from 'node:crypto'

// One outstanding invitation per device. The authenticated CLI relay owns
// its lease. The agent can see the device id but never the lease or path.
export function deviceChannel(provider){
  const offers=new Map()
  function remove(offer){
    if(offers.get(offer.peer)!==offer)return
    offers.delete(offer.peer)
    clearTimeout(offer.timer)
    offer.poll?.resolve(null)
    offer.answer?.reject(Error('Device unavailable'))
  }
  return {
    async control({action,peer,lease,result}){
      if(typeof peer!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(peer)||peer===provider.id)throw Error()
      if(action==='offer'){
        if(offers.has(peer)||offers.size>=16)throw Error()
        const offer={peer,lease:randomUUID()}
        offer.timer=setTimeout(()=>remove(offer),30000)
        offers.set(peer,offer)
        return offer.lease
      }
      const offer=offers.get(peer)
      if(!offer||offer.lease!==lease)throw Error()
      if(action==='revoke'){remove(offer);return true}
      if(action==='poll'&&!offer.poll&&!offer.answer){
        clearTimeout(offer.timer)
        offer.timer=setTimeout(()=>remove(offer),20000)
        const poll=offer.poll=Promise.withResolvers()
        const message=await poll.promise
        offer.poll=null
        return message
      }
      if(action==='finish'&&offer.answer&&offer.requestId===result?.requestId){
        offer.answer.resolve(result)
        remove(offer)
        return true
      }
      throw Error()
    },
    available(){return [...offers.values()].filter(o=>o.poll&&!o.answer).map(o=>o.peer)},
    async list(peer,signal){
      const offer=offers.get(peer)
      if(!offer?.poll||offer.answer||signal?.aborted)throw Error('Device unavailable')
      return provider.list(peer,async message=>{
        if(signal?.aborted||offers.get(peer)!==offer||!offer.poll||offer.answer)throw Error()
        const answer=offer.answer=Promise.withResolvers()
        offer.requestId=message.requestId
        const cancel=()=>remove(offer)
        signal?.addEventListener('abort',cancel,{once:true})
        try{
          offer.poll.resolve(message)
          return await answer.promise
        }finally{
          signal?.removeEventListener('abort',cancel)
          remove(offer)
        }
      })
    }
  }
}
