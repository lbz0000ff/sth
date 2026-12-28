import http from 'node:http'
import https from 'node:https'
import {randomBytes,createHmac} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'

const assets=new Map()
for(const [name,type] of Object.entries({'manifest.webmanifest':'application/manifest+json','mobile.js':'text/javascript','choice.js':'text/javascript','mobile.css':'text/css','sw.js':'text/javascript','icon.png':'image/png','pair.html':'text/html'})){
  assets.set('/ls/'+name,[type,await readFile(new URL(name,import.meta.url))])
}
const head='<link rel="manifest" href="/ls/manifest.webmanifest"><link rel="apple-touch-icon" href="/ls/icon.png"><link rel="stylesheet" href="/ls/mobile.css"><script defer src="/ls/mobile.js"></script>'
export function gateway({web,dshHome,entry,coreId},origin,login,{desktop=false,tls}={}){
  if(web.host!=='127.0.0.1'||!login)throw Error('需要本机服务和用户身份')
  if(tls&&(desktop||!tls.key||!tls.cert||new URL(origin).protocol!=='https:'))throw Error('Invalid LAN configuration')
  // Local storage namespace only. Never expose the global Core id to mobile JS.
  const archiveScope=coreId?createHmac('sha256',coreId).update('telemono-history:'+origin).digest('hex'):''
  const mobileHead=head.replace('<script defer','<script data-history-scope="'+archiveScope+'" defer')
  const target='http://127.0.0.1:'+web.port
  const devices=new Map()
  const tunnel={id:'desktop',streams:new Set()}
  const host=new URL(origin).host
  let code,expires,attempts,auth
  function issue(){
    code=randomBytes(6).toString('hex')
    expires=Date.now()+300000
    attempts=0
    return code
  }
  async function session(){
    const url=entry?await entry():(await import('../desktop/service.mjs')).localUrl(
      await readFile(join(dshHome,'web.stdout.log'),'utf8'),target)
    const parsed=URL.parse(url)
    if(!parsed||parsed.origin!==target||parsed.username||parsed.password)throw Error()
    const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(5000)})
    const value=r.headers.get('set-cookie')?.split(';')[0]
    if(r.status!==303||!value)throw Error()
    return value
  }
  function allowed(req){
    const h=req.headers
    return h.host===host && (tls?req.socket.encrypted===true:h['tailscale-user-login']===login) &&
      (!h.origin || h.origin===origin) && h['sec-fetch-site']!=='cross-site' &&
      /^\/(?![\/\\])/.test(req.url) && !req.url.includes('\\')
  }
  function device(req){
    if(desktop)return tunnel
    const key=req.headers.cookie?.match(/(?:^|; *)__Host-ls=([a-f0-9]{64})(?:;|$)/)?.[1]
    const entry=devices.get(key)
    if(entry && entry.expires>Date.now())return entry
  }
  function revoke(id){
    for(const [key,d] of devices){
      if(d.id!==id)continue
      devices.delete(key)
      clearTimeout(d.timer)
      for(const stream of d.streams)stream.destroy()
      return true
    }
    return false
  }
  function track(d,stream){
    d.streams.add(stream)
    const forget=()=>d.streams.delete(stream)
    stream.once('close',forget)
    if(stream.destroyed)forget()
  }
  async function upstream(req,upgrade=false){
    const h={...req.headers,host:web.host+':'+web.port}
    for(const k in h)if(/^(tailscale-|x-forwarded-|forwarded|authorization|cookie|referer|proxy-|connection|upgrade|accept-encoding)/i.test(k))delete h[k]
    // Preserve compression for DSH bundles. Only the mobile document is rewritten.
    if(!upgrade&&(desktop||req.url!=='/')&&req.headers['accept-encoding'])
      h['accept-encoding']=req.headers['accept-encoding']
    if(h.origin)h.origin=target
    if(upgrade)Object.assign(h,{connection:'Upgrade',upgrade:'websocket'})
    auth??=session().catch(e=>{auth=null;throw e})
    h.cookie=await auth
    // Keep the client transport alive, but never reuse a half-closed DSH
    // loopback socket across devices. Retrying a failed POST could duplicate work.
    return http.request({agent:false,host:web.host,port:web.port,path:req.url,method:req.method,headers:h})
  }
  const server=tls?https.createServer({...tls,minVersion:'TLSv1.2'}):http.createServer()
  server.on('request',(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','same-origin')
    res.setHeader('X-Frame-Options','SAMEORIGIN')
    const fail=status=>{
      if(res.headersSent)return res.end()
      res.writeHead(status,{'content-type':'text/plain; charset=utf-8'})
      res.end(status===403?'无法连接，请核对地址和配对码。':
        status===401?'配对已过期，请重新打开首页。':'Telemono 主机暂时不可用，请稍后重试。')
    }
    const asset=path=>{
      const [type,body]=assets.get(path)
      res.setHeader('Content-Type',type+'; charset=utf-8')
      if(path==='/ls/sw.js')res.setHeader('Service-Worker-Allowed','/')
      res.end(body)
    }
    async function handle(){
      if(!allowed(req))return fail(403)
      if(!desktop&&assets.has(req.url))return asset(req.url)
      if(!desktop&&req.url==='/ls/pair' && req.method==='POST'){
        if(req.headers.origin!==origin||!code||Date.now()>expires||++attempts>8)return fail(403)
        let body=''
        for await(const chunk of req){body+=chunk;if(body.length>128)return fail(413)}
        if(!code||Date.now()>expires||new URLSearchParams(body).get('code')?.trim().toLowerCase()!==code)return fail(403)
        code=null
        const key=randomBytes(32).toString('hex')
        const id=randomBytes(5).toString('hex')
        const ttl=86400000*7
        const timer=setTimeout(()=>revoke(id),ttl).unref()
        const kind=/Android/i.test(req.headers['user-agent'])?'Android':/iPad|Macintosh/i.test(req.headers['user-agent'])?'Apple':'Web'
        devices.set(key,{id,kind,expires:Date.now()+ttl,streams:new Set(),timer})
        res.writeHead(303,{location:'/','set-cookie':'__Host-ls='+key+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800'})
        return res.end()
      }
      const d=device(req)
      if(!d)return req.url==='/'?asset('/ls/pair.html'):fail(401)
      if(req.url==='/ls/status' && req.method==='GET'){
        res.setHeader('Content-Type','application/json')
        return res.end(JSON.stringify(desktop?{id:d.id,coreId}:{id:d.id,archiveScope}))
      }
      if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!==origin)return fail(403)
      const proxy=await upstream(req)
      proxy.on('error',e=>{
        if(res.destroyed||res.writableEnded)return
        console.warn('upstream',e.code)
        fail(502)
      })
      if(res.destroyed||device(req)!==d){proxy.destroy();return fail(401)}
      track(d,res)
      res.on('close',()=>{if(!res.writableEnded)proxy.destroy()})
      proxy.on('response',r=>{
        if(r.statusCode===401)auth=null
        const headers={...r.headers}
        // The outer HTTPS connection has its own lifetime and framing.
        for(const key of ['connection','keep-alive','transfer-encoding'])delete headers[key]
        delete headers['set-cookie']
        const html=!desktop && req.url==='/' && headers['content-type']?.includes('text/html')
        if(html){delete headers['content-length'];delete headers.etag;headers['cache-control']='no-store'}
        res.writeHead(r.statusCode,headers)
        r.on('error',()=>res.destroy())
        if(!html)return r.pipe(res)
        let text=''
        r.setEncoding('utf8').on('data',s=>text+=s).on('end',()=>res.end(text.replace('</head>',mobileHead+'</head>')))
      })
      req.pipe(proxy)
    }
    handle().catch(()=>fail(503))
  })
  server.on('upgrade',(req,socket,buf)=>{
    const d=device(req)
    if(!allowed(req)||!d||req.headers.origin!==origin||req.headers.upgrade?.toLowerCase()!=='websocket')return socket.destroy()
    track(d,socket)
    socket.on('error',()=>socket.destroy())
    upstream(req,true).then(p=>{
      p.on('error',()=>socket.destroy())
      p.on('response',r=>{if(r.statusCode===401)auth=null;r.resume();socket.destroy()})
      p.on('upgrade',(r,remote,extra)=>{
        if(socket.destroyed||device(req)!==d)return remote.destroy()
        remote.on('error',()=>socket.destroy())
        socket.on('close',()=>remote.destroy())
        remote.on('close',()=>socket.destroy())
        socket.write('HTTP/1.1 101 Switching Protocols\r\n')
        for(const [k,v] of Object.entries(r.headers))if(k!=='set-cookie')socket.write(k+': '+v+'\r\n')
        socket.write('\r\n')
        if(extra.length)socket.write(extra)
        if(buf.length)remote.write(buf)
        socket.pipe(remote).pipe(socket)
      })
      p.end()
    }).catch(()=>socket.destroy())
  })
  const list=()=>Array.from(devices.values(),({id,kind,expires,streams})=>({id,kind,expires,connections:streams.size}))
  return {server,issue,list,revoke}
}



