import {globSync} from 'node:fs'
import {resolve} from 'node:path'
import {inspect} from './inspect.mjs'

const patterns=['deepseek-harness/packages/*/*/package.json']
if(process.argv[2])patterns.push(resolve(process.argv[2]).replaceAll('\\','/')+'/examples/plugins/*/package.json')
for(const pattern of patterns){
  const files=globSync(pattern).sort()
  if(!files.length)throw Error('No manifests found for '+pattern)
  const counts={},excluded=[]
  for(const f of files){
    const p=await inspect(f)
    const key=[p.hostStatus,p.ui,p.dshGo?'dshGo':'standard'].join('/')
    counts[key]=(counts[key]||0)+1
    if(p.hostStatus==='unsupported')excluded.push(p.name)
  }
  console.log(JSON.stringify({total:files.length,counts,excluded},null,2))
}
