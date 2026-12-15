import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { deploymentEnv, dshCliArgs, loadDeployment } from './personal-agent-config.mjs'

try {
  const deployment = await loadDeployment()
  await mkdir(deployment.dshHome, { recursive: true })
  await mkdir(deployment.workspace, { recursive: true })
  const { host, port, publicUrl } = deployment.web
  const args = [...(deployment.cliArgs ?? dshCliArgs), 'web', '--host', host, '--port', String(port)]
  if (publicUrl) args.push('--public-url', publicUrl)
  if (!process.argv.includes('--open-browser')) args.push('--no-open')

  const child = spawn(process.execPath, args, {
    cwd: deployment.dshSource,
    env: deploymentEnv(deployment),
    stdio: 'inherit',
  })
  const terminate = () => { child.kill('SIGTERM') }
  const interrupt = () => { child.kill('SIGINT') }
  process.on('SIGTERM', terminate)
  process.on('SIGINT', interrupt)
  const result = await new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', (code, signal) => resolve(code ?? (signal === 'SIGTERM' ? 143 : 130)))
  }).finally(() => {
    process.off('SIGTERM', terminate)
    process.off('SIGINT', interrupt)
  })
  process.exitCode = result
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
