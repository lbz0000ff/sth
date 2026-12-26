import {routes} from './routes.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'

test('prefer LAN, fail over, then try LAN again after reconnect',()=>{
  const r=routes('192.0.2.42')
  const lan=r.next(),remote=r.next()
  assert(lan.args.includes('HostName=192.0.2.42'))
  assert(!remote.args.some(a=>a.startsWith('HostName=')))
  for(const route of [lan,remote]){
    for(const arg of ['BatchMode=yes','StrictHostKeyChecking=yes','HostKeyAlias=lbzpi','UpdateHostKeys=no','ForwardAgent=no'])
      assert(route.args.includes(arg))
  }
  assert.deepEqual(r.next(),lan)
  r.connected()
  assert.deepEqual(r.next(),lan)
})

test('without an explicit test IP every attempt uses SSH hostname resolution',()=>{
  for(const input of ['', 'not-an-ip', '10.0.0.1 -oProxyCommand=x']){
    const r=routes(input)
    for(let i=0;i<4;i++)assert(!r.next().args.some(a=>a.startsWith('HostName=')))
    r.connected()
    assert.equal(r.next().name,'主机名')
  }
})
