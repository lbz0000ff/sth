import {request} from './local.mjs'

// Resolve the launch credential only in the trusted host-side gateway.
export async function uiConfig(root){
  const {coreId}=await request(root,'status')
  const entry=()=>request(root,'ui-entry',undefined,coreId)
  const url=URL.parse(await entry())
  if(url?.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.username||url.password)
    throw Error('Start Telemono with --ui on loopback')
  return {coreId,web:{host:'127.0.0.1',port:Number(url.port)},entry}
}

// A new SSH process owns one loopback gateway. The Web login never crosses SSH.
export async function desktopGateway(root,port){
  if(!Number.isInteger(port)||port<20000||port>59999||process.stdin.isTTY||process.stdout.isTTY)
    throw Error('Desktop transport only')
  const [{gateway},{randomBytes},{once}]=await Promise.all([
    import('../mobile/gateway.mjs'),import('node:crypto'),import('node:events')
  ])
  const secret=randomBytes(32).toString('hex')
  const config=await uiConfig(root)
  const {server}=gateway(config,'http://127.0.0.1:14381',secret,{desktop:true})
  server.listen(port,'127.0.0.1')
  await once(server,'listening')
  process.stdin.once('end',()=>process.exit(0))
  process.stdin.resume()
  process.stdout.write(secret+'\n')
}
