// A trusted local controller grants one operation to an already authenticated peer.
// No peer-supplied paths, credentials, executable source or generic DSH transport.
import {appendFile,mkdir,readFile,writeFile,realpath,stat,opendir} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {join} from 'node:path'

const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v)
export async function deviceIdentity(root){
  const dir=join(root,'device')
  await mkdir(dir,{recursive:true,mode:0o700})
  const file=join(dir,'id')
  try{await writeFile(file,randomUUID(),{flag:'wx',mode:0o600})}
  catch(e){if(e.code!=='EEXIST')throw e}
  const id=await readFile(file,'utf8')
  if(!uuid(id))throw Error('Invalid device identity')
  return id
}

export async function deviceProvider(root){
  const id=await deviceIdentity(root)
  const grants=new Map()
  const audit=(peer,requestId,event)=>appendFile(join(root,'device','audit.jsonl'),
    JSON.stringify({at:Date.now(),id,peer,requestId,event,operation:'directory.list'})+'\n',{mode:0o600})
  function validate(peer){
    if(!uuid(peer)||peer===id)throw Error('Invalid peer')
  }
  return {
    id,
    // Called locally, never dispatched on the incoming channel. Grants expire on restart.
    async allow(peer,directory,ttl=300000){
      validate(peer)
      if(!Number.isSafeInteger(ttl)||ttl<1||ttl>300000)throw Error('Invalid duration')
      const path=await realpath(directory)
      const info=await stat(path,{bigint:true})
      if(!info.isDirectory())throw Error('Expected directory')
      const grant={path,dev:info.dev,ino:info.ino,expires:Date.now()+ttl}
      await audit(peer,null,'grant')
      grants.set(peer,grant)
    },
    async revoke(peer){
      validate(peer)
      grants.delete(peer)
      await audit(peer,null,'revoke')
    },
    // peer is supplied by the transport, never taken from the message.
    async receive(peer,message){
      validate(peer)
      if(!uuid(message?.requestId)||message.operation!=='directory.list'||Object.keys(message).length!==2)throw Error('Invalid operation')
      const {requestId}=message
      const grant=grants.get(peer)
      const valid=()=>grant&&grants.get(peer)===grant&&grant.expires>Date.now()
      try{
        await audit(peer,requestId,'requested')
        if(!valid())throw Error()
        const verify=async()=>{
          const info=await stat(grant.path,{bigint:true})
          if(!valid()||info.dev!==grant.dev||info.ino!==grant.ino||await realpath(grant.path)!==grant.path)throw Error()
        }
        await verify()
        const names=[]
        let truncated=false
        for await(const item of await opendir(grant.path)){
          if(!valid())throw Error()
          if(names.length===100){truncated=true;break}
          names.push(item.name)
        }
        await verify()
        await audit(peer,requestId,'completed')
        if(!valid())throw Error()
        return {requestId,names,truncated}
      }catch{
        await audit(peer,requestId,'denied')
        throw Error('Device unavailable or denied')
      }
    },
    async list(peer,send){
      validate(peer)
      const requestId=randomUUID()
      await audit(peer,requestId,'sent')
      try{
        const r=await send({operation:'directory.list',requestId})
        if(r?.requestId!==requestId||!Array.isArray(r.names)||r.names.length>100||
          r.names.some(x=>typeof x!=='string'||x.length>255||/[\/\\\0]/.test(x))||typeof r.truncated!=='boolean')throw Error()
        await audit(peer,requestId,'received')
        return {requestId,names:r.names,truncated:r.truncated}
      }catch{
        await audit(peer,requestId,'failed')
        throw Error('Device unavailable or denied')
      }
    }
  }
}
