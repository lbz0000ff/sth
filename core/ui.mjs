import {request} from './local.mjs'

// Resolve the launch credential only in the trusted host-side gateway.
export async function uiConfig(root){
  const entry=()=>request(root,'ui-entry')
  const url=URL.parse(await entry())
  if(url?.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.username||url.password)
    throw Error('Start Telemono with --ui on loopback')
  return {web:{host:'127.0.0.1',port:Number(url.port)},entry}
}
