import {serve,request} from './local.mjs'
import {resolve,join} from 'node:path'
import {mkdtemp,writeFile} from 'node:fs/promises'
import {createServer} from 'node:net'
import {once} from 'node:events'

// Run only from a private temporary extraction on the test host.
if(!/^\/tmp\/telemono-check-[a-zA-Z0-9]+$/.test(process.cwd()))throw Error('Temporary directory required')
const root=await mkdtemp(join(process.cwd(),'isolated-'))
const probe=createServer().listen(0,'127.0.0.1')
await once(probe,'listening')
const port=probe.address().port
await new Promise(r=>probe.close(r))
const service=await serve(root,resolve(process.env.TELEMONO_DSH),true,port)
async function close(){await service.close();process.exit()}
process.once('SIGTERM',close)
process.once('SIGINT',close)
setTimeout(close,900000).unref()
await request(root,'prompt',{text:'再聊别的'})
await writeFile('test-root',root,{flag:'wx',mode:0o600})
console.log('ready')
