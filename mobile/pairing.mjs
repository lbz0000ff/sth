import {createInterface} from 'node:readline'

export function pairingConsole({issue,list,revoke},origin,close){
  const input=createInterface({input:process.stdin,output:process.stdout})
  function pair(){console.log('仅供本人输入，5 分钟内有效：',issue())}
  console.log('在自己的设备上打开',origin)
  console.log('回车重新生成配对码，list 查看设备，revoke 设备编号 撤销授权，退出撤销全部连接。')
  pair()
  input.on('line',line=>{
    const command=line.trim()
    if(!command)return pair()
    if(command==='list')return console.table(list())
    if(command.startsWith('revoke '))console.log(revoke(command.slice(7))?'已断开':'未找到设备')
  })
  input.on('close',close)
}
