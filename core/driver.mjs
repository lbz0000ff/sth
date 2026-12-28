import {createInterface} from 'node:readline'
import {isAbsolute} from 'node:path'
import {deviceProvider} from './device.mjs'
import {deviceChannel} from './device-channel.mjs'
import {randomUUID} from 'node:crypto'

export const inject=['llm','typert']
export async function apply(ctx){
  const devices=process.env.TELEMONO_DEVICE_ROOT?deviceChannel(await deviceProvider(process.env.TELEMONO_DEVICE_ROOT)):null
  if(devices)ctx.provide('telemonoDevice',devices)
  if(process.env.TELEMONO_FIXTURE==='1')(await import('./fixture.mjs')).installModel(ctx)
  if(process.env.TELEMONO_UI!=='1')ctx.provide('fileUploads',{
    registerAgentResolver:()=>()=>{}, resolve:()=>undefined,retirePrompt(){},
    bindPrompt(agent,ids){
      if(ids.length)throw Error('Text only')
      return {commit(){},[Symbol.dispose](){}}
    }
  })
  ctx.inject(['personalTasks','sessionController','schedule','sessions','workspaceRegistry'],async c=>{
    const id=await c.personalTasks.ensureMain()
    const {agent,error}=await c.sessionController.resolveAgent(id)
    if(error)throw error
    const session=agent.session
    const reply=value=>process.stdout.write(JSON.stringify(value)+'\n')
    const input=createInterface({input:process.stdin})
    async function call(method,params={}){
      if(method==='device-control'&&devices)return devices.control(params)
      if(method==='status')return {sessionId:id,seq:session.seq,web:!!c.get('webServer'),model:agent.model.current()}
      if(method==='key-status'||method==='key-set'){
        const credentials=c.get('credentials')
        if(!credentials)throw Error()
        const ref='DEEPSEEK_API_KEY'
        if(method==='key-set'){
          const key=params.value
          if(typeof key!=='string'||!key||key.length>4096||/[^!-~]/.test(key))throw Error()
          await credentials.set(ref,key)
        }
        const {configured}=await credentials.describe(ref)
        return {provider:'deepseek-official',apiKeyConfigured:configured,verified:false}
      }
      if(method==='workspaces'){
        const registry=c.workspaceRegistry
        if(params.path!==undefined){
          if(typeof params.path!=='string'||!isAbsolute(params.path))throw Error()
          await registry.create(params.path)
        }
        return registry.list().map(({id:workspaceId,path,title,sessionIds})=>({
          id:workspaceId,path,title,main:sessionIds.includes(id),sessions:sessionIds.length
        }))
      }
      if(method==='target'){
        if(c.get('execHostPolicy')){
          if((params.local===true||params.host!==undefined)&&c.get('agents').turnBoundaryOf(session).openTurnStartSeq!=null)throw Error('Session busy')
          return (await import('./exec-host.mjs')).target(c,session,agent,params)
        }
        const router=c.get('toolEnvironments')
        if(!router)throw Error('Environment routing not enabled')
        if((params.local===true||params.host!==undefined)&&c.get('agents').turnBoundaryOf(session).openTurnStartSeq!=null)throw Error('Session busy')
        if(params.local===true)await router.set(session,undefined)
        else if(params.host!==undefined){
          if(typeof params.host!=='string'||typeof params.cwd!=='string')throw Error()
          await router.set(session,{host:params.host,cwd:params.cwd})
        }
        return {selected:router.selectionOf(session)??null,hosts:router.hosts(),ui:!!c.get('environmentOption')}
      }
      if(method==='environments'){
        const registry=c.get('execHosts')??c.get('environments')
        return {available:!!registry,items:registry?registry.list().map(({handle,displayName})=>({handle,displayName})):[]}
      }
      if(method==='bundle-toggle'){
        const {name,enabled}=params
        const manager=c.get('pluginManager')
        if(typeof name!=='string'||typeof enabled!=='boolean'||['@deepseek-ai/dsh-base','@deepseek-ai/dsh-web-app','@local/dsh-personal-agent'].includes(name))throw Error()
        const bundle=(await manager.listBundles()).find(b=>b.name===name)
        if(!bundle||!bundle.installed)throw Error()
        const {changed,application}=await manager.setBundleEnabled(name,enabled)
        return {name,changed,application}
      }
      if(method==='bundles'){
        const all=await c.get('pluginManager').listBundles()
        return all.filter(b=>b.enabled||b.installed).map(({name,version,enabled,installed,availability,error})=>
          ({name,version,enabled,installed,availability,failed:!!error}))
      }
      if(method==='model'){
        const {provider,model}=params
        if(![provider,model].every(v=>typeof v==='string'&&v.trim()&&v.length<=200))throw Error()
        return c.sessionController.selectModel({sessionId:id,provider,model})
      }
      if(method==='search'&&typeof params.query==='string'&&params.query.trim()&&params.query.length<=100)
        return c.personalTasks.perform({action:'search',query:params.query})
      if(method==='history'){
        const start=params.after??Math.max(0,session.seq-512)
        if(!Number.isSafeInteger(start)||start<0||start>session.seq)throw Error('Invalid cursor')
        const end=Math.min(start+512,session.seq)
        const rows=await session.readEvents(start,end)
        const items=[]
        const turns=[]
        for(const {type,data,seq,time} of rows){
          if(type==='turn/end')turns.push({seq,reason:data.reason?.kind})
          const user=type==='user/message'&&data.source?.kind==='user'
          if(!user&&type!=='assistant/message')continue
          const text=(user?data.content:data.message.content).filter(p=>p.type==='text').map(p=>p.text).join('')
          if(text)items.push({seq,time,role:user?'user':'assistant',text,requestId:user?data.source.rpcId:undefined})
        }
        return {items,seq:end,start,turns,more:session.seq>end}
      }
      if(method==='tasks'){
        const signal=new AbortController()
        try{for await(const f of c.personalTasks.watch(signal.signal))return {tasks:f.tasks,schedules:f.schedules}}
        finally{signal.abort()}
      }
      if(method==='prompt'){
        if(typeof params.text!=='string'||!params.text.trim()||params.text.length>32000)throw Error('Invalid text')
        const requestId=params.requestId??randomUUID()
        if(typeof requestId!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId))throw Error('Invalid requestId')
        const receipt=await c.sessionController.prompt({sessionId:id,mode:'queue',requestId,content:[{type:'text',text:params.text}]},AbortSignal.timeout(30000))
        return {requestId,accepted:receipt.accepted}
      }
      throw Error('Unknown method')
    }
    reply({jsonrpc:'2.0',method:'ready'})
    input.on('line',async line=>{
      let req
      try{
        req=JSON.parse(line)
        const result=await call(req.method,req.params)
        reply({jsonrpc:'2.0',id:req.id,result})
      }catch{reply({jsonrpc:'2.0',id:req?.id??null,error:{code:-32000,message:'Request failed'}})}
    })
    input.on('close',async()=>{await c.sessions.flush(session);process.exit(0)})
    return ()=>input.close()
  })
}


