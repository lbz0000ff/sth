import {join} from 'node:path'
import {homedir,networkInterfaces} from 'node:os'
import {once} from 'node:events'
import {readFile,stat} from 'node:fs/promises'
import {X509Certificate} from 'node:crypto'
import {gateway} from './gateway.mjs'
import {pairingConsole} from './pairing.mjs'

// Bind a single home interface, never a wildcard, VPN or container bridge.
export function lanAddress(interfaces,selected){
  const addresses=Object.entries(interfaces)
    .filter(([name])=>selected?name===selected:/^(?:wlan|eth)\d+$/.test(name))
    .flatMap(([,list])=>list)
    .filter(i=>!i.internal && i.family==='IPv4' &&
      /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(i.address))
  if(addresses.length!==1)throw Error('Select one private LAN interface with TELEMONO_LAN_INTERFACE')
  return addresses[0].address
}

export async function start(config){
  if(!process.stdin.isTTY||!process.stdout.isTTY)throw Error('Interactive terminal required')
  const host='lbzpi.local',port=8444
  const address=lanAddress(networkInterfaces(),process.env.TELEMONO_LAN_INTERFACE)
  const origin='https://'+host+':'+port
  const folder=join(homedir(),'.config/telemono/lan-mdns')
  const path=join(folder,'server.key')
  if((await stat(path)).mode&0o077)throw Error('LAN key must be private')
  const cert=await readFile(join(folder,'server.pem'))
  const x=new X509Certificate(cert)
  if(!x.checkHost(host,{wildcards:false,subject:'never'})||Date.parse(x.validTo)<=Date.now())throw Error('Invalid LAN certificate')
  const tls={key:await readFile(path),cert}
  const control=gateway(config,origin,'lan',{tls})
  control.server.listen(port,address)
  await once(control.server,'listening')
  pairingConsole(control,origin,()=>process.exit())
}
