import {routes} from './routes.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'

test('prefer LAN, fail over, then try LAN again after reconnect',()=>{
  const r=routes()
  const lan=r.next(),remote=r.next()
  assert(lan.args.includes('HostName=192.168.0.105'))
  assert(!remote.args.some(a=>a.startsWith('HostName=')))
  for(const route of [lan,remote]){
    for(const arg of ['BatchMode=yes','StrictHostKeyChecking=yes','HostKeyAlias=lbzpi','UpdateHostKeys=no','ForwardAgent=no'])
      assert(route.args.includes(arg))
  }
  assert.deepEqual(r.next(),lan)
  r.connected()
  assert.deepEqual(r.next(),lan)
})
