import {join} from 'node:path'
import {homedir} from 'node:os'
import {once} from 'node:events'
import {readFile,stat} from 'node:fs/promises'
import {X509Certificate} from 'node:crypto'
import {gateway} from './gateway.mjs'
import {pairingConsole} from './pairing.mjs'

export async function start(config){
  if(!process.stdin.isTTY||!process.stdout.isTTY)throw Error('Interactive terminal required')
  const host='192.168.0.105',port=8444
  const origin='https://'+host+':'+port
  const folder=join(homedir(),'.config/telemono/lan')
  const path=join(folder,'server.key')
  if((await stat(path)).mode&0o077)throw Error('LAN key must be private')
  const cert=await readFile(join(folder,'server.pem'))
  const x=new X509Certificate(cert)
  if(!x.checkIP(host)||Date.parse(x.validTo)<=Date.now())throw Error('Invalid LAN certificate')
  const tls={key:await readFile(path),cert}
  const control=gateway(config,origin,'lan',{tls})
  control.server.listen(port,host)
  await once(control.server,'listening')
  pairingConsole(control,origin,()=>process.exit())
}
