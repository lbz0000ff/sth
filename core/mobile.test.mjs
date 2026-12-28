import {serve,request} from './local.mjs'
import {uiConfig} from './ui.mjs'
import {fixtureWindow} from '../desktop/fixture-window.mjs'
import {verify} from '../mobile/verify.mjs'
import {mkdtemp,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {createServer} from 'node:net'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'
const dshSource=resolve(process.env.TELEMONO_DSH||'deepseek-harness')
const root=await mkdtemp(join(tmpdir(),'telemono-mobile-'))
await mkdir(join(root,'design-preview'))
console.log('Isolated preview',root)
const socket=createServer().listen(0,'127.0.0.1')
await once(socket,'listening')
const port=socket.address().port
await new Promise(r=>socket.close(r))
const service=await serve(root,dshSource,true,port)
try{
  const status=await request(root,'status')
  for(let i=0;i<15;i++)await request(root,'prompt',{text:'第 '+i+' 条测试消息'})
  for(let i=0;i<150;i++){
    if((await request(root,'history')).items.length>=30)break
    await sleep(100)
  }
  const handoff=process.argv.includes('--handoff')?()=>fixtureWindow(root,true):undefined
  await verify({...await uiConfig(root),handoff,dshSource,dshHome:root,expectedSession:status.sessionId})
  assert.equal((await request(root,'history')).items.filter(r=>r.text==='跨端断线恢复测试').length,1)
  if(handoff){
    const items=(await request(root,'history')).items
    for(const text of ['紧接着问','收到后续消息。','再聊别的','换个话题继续。'])assert.equal(items.filter(row=>row.text===text).length,1)
  }
  console.log('PASS phone and tablet share CLI history')
}finally{await service.close()}
