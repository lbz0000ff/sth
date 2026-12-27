import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {join} from 'node:path'
import {routes} from './routes.mjs'

export async function diagnose(target,run=promisify(execFile)){
  const {args}=routes('',target).next()
  const command='if test -x ~/.local/bin/telemono; then ~/.local/bin/telemono status; elif test -x ~/.local/bin/project8443-core; then ~/.local/bin/project8443-core status; else exit 31; fi'
  try{
    const {stdout}=await run(join(process.env.SystemRoot||'','System32/OpenSSH/ssh.exe'),[...args,target,command],{windowsHide:true,timeout:12000,maxBuffer:65536})
    const s=JSON.parse(stdout)
    if(typeof s.web!=='boolean')throw Error()
    const model=[s.model?.provider,s.model?.model].filter(v=>typeof v==='string'&&v.length<128).join(' / ')
    return {web:s.web,message:'Core 已连接 · '+(s.web?'工作台已启用':'工作台未启用，需启动支持 --ui 的 Core')+'。\n'+(model?'当前模型 '+model+'。未验证授权或额度。':'尚未选择模型。')}
  }catch(e){
    return {message:e.code===31?'SSH 已连接，未找到 Telemono CLI。':e.code===255?'SSH 连接失败，请核对地址、已信任的主机密钥和登录权限。':'未收到有效的 Core 状态，请检查服务是否运行。'}
  }
}
