import {serve,request} from './local.mjs'
import {mkdtemp,cp,readFile,writeFile} from 'node:fs/promises'
import {prepare} from './boot.mjs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const source=resolve(process.env.TELEMONO_DSH||'deepseek-harness')
const {chromium}=createRequire(join(source,'apps/web/package.json'))('playwright')
const root=await mkdtemp(join(tmpdir(),'telemono-web-'))
const socket=createServer().listen(0,'127.0.0.1')
await once(socket,'listening')
const port=socket.address().port
await new Promise(r=>socket.close(r))
import {randomBytes} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
let service=await serve(root,source,true,port)
let browser
try{
  browser=await chromium.launch({channel:'msedge'})
  const owner=await browser.newContext()
  const guest=await browser.newContext()
  const origin='http://127.0.0.1:'+port
  const auth=await owner.request.get(await request(root,'ui-entry'),{maxRedirects:0}).catch(()=>{throw Error('Owner login failed')})
  assert.equal(auth.status(),303)
  const post=async(ctx,path,data)=>{
    const res=await ctx.request.post(origin+'/'+path,{headers:{origin},data})
    assert.equal(res.status(),200,path)
    return res.json()
  }
  const rpc=async(ctx,method,args={})=>{
    const {result}=await post(ctx,'api/'+method,{type:'client-request',rpcId:randomUUID(),method,payload:{args}})
    assert(result?.ok,method)
    return result.value
  }
  const check=async()=> (await guest.request.head(origin)).status()
  assert.equal(await check(),401)
  for(const decision of ['deny','allow']){
    const data={id:randomUUID(),secret:randomBytes(32).toString('base64url')}
    const ticket=await post(guest,'pairing/request',data)
    const {requests}=await rpc(owner,'remoteConnection/pairingRequests')
    assert(requests.some(r=>r.id===data.id&&r.code===ticket.code&&!r.secret))
    await rpc(owner,'remoteConnection/decidePairing',{id:data.id,decision})
    await wait(ticket.pollIntervalMs+100)
    const response=await post(guest,'pairing/status',data)
    assert.equal(response.status,decision==='allow'?'completed':'denied')
    assert.equal(await check(),decision==='allow'?200:401)
  }
  const id=(await request(root,'status')).sessionId
  assert((await rpc(guest,'personal/main')).sessionId===id)
  await rpc(guest,'remoteConnection/pairingRequests')
  console.log('PASS denied then approved, full owner access and same session')
  await service.close()
  service=await serve(root,source,true,port)
  assert.equal(await check(),200)
  assert((await rpc(guest,'personal/main')).sessionId===id)
  await guest.clearCookies()
  assert.equal(await check(),401)
  console.log('PASS remote browser login survives restart, clearing client cookies removes access')
}finally{await browser?.close();await service.close()}
