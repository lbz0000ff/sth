import {execFile,spawn} from 'node:child_process'
import {promisify} from 'node:util'
import {once} from 'node:events'
import {createInterface} from 'node:readline'

import {gateway} from './gateway.mjs'
const cli=process.platform==='win32'?process.env.ProgramFiles+'\\Tailscale\\tailscale.exe':'tailscale'
const json=async args=>JSON.parse((await promisify(execFile)(cli,args,{windowsHide:true})).stdout)
export async function start(config){
const state=await json(['status','--json'])
const login=state.User?.[state.Self?.UserID]?.LoginName
const name=state.Self?.DNSName?.replace(/\.$/,'')
if(!login||state.BackendState!=='Running'||!name?.endsWith('.ts.net'))throw Error('请先登录 Tailscale')
const existing=await json(['serve','status','--json'])
if(existing?.TCP?.['8443']||existing?.AllowFunnel?.[name+':8443'])throw Error('8443 已配置，请核对当前 Serve 规则')
const origin='https://'+name+':8443'
const {server,issue,list,revoke}=gateway(config,origin,login)
server.listen(4382,'127.0.0.1')
await once(server,'listening')
const child=spawn(cli,['serve','--https=8443','http://127.0.0.1:4382'],{stdio:'inherit',windowsHide:true})
const input=createInterface({input:process.stdin,output:process.stdout})
function pair(){console.log('仅供本人输入，5 分钟内有效：',issue())}
console.log('在同一账户的手机或 iPad 上打开',origin)
console.log('按回车生成新配对码。退出此窗口将撤销全部移动连接。')
pair()
console.log('输入 list 查看设备，revoke 设备编号 断开指定设备。')
input.on('line',line=>{
  const command=line.trim()
  if(!command)return pair()
  if(command==='list')return console.table(list())
  if(command.startsWith('revoke '))console.log(revoke(command.slice(7))?'已断开':'未找到设备')
})
input.on('close',()=>child.kill())
child.on('exit',code=>process.exit(code??0))
}
if(import.meta.main)await start(await (await import('../personal-agent-config.mjs')).loadDeployment())
