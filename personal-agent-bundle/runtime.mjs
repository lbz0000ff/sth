import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

// The local bundle is linked into the profile, outside the launcher package's
// dependency tree. Resolve against the running DSH, including its base bundle.
const launcher = createRequire(pathToFileURL(process.argv[1]))
const base = createRequire(launcher.resolve('@deepseek-ai/dsh-base/package.json'))

export function fromHost(name) {
  let file
  try {
    file = launcher.resolve(name)
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error
    file = base.resolve(name)
  }
  return import(pathToFileURL(file).href)
}

export function fromGateway(name) {
  const gateway = createRequire(base.resolve('@deepseek-ai/dsh-api-gateway'))
  return import(pathToFileURL(gateway.resolve(name)).href)
}
