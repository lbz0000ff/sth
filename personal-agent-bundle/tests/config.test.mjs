import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadDeployment, resolveDshCliArgs } from '../../personal-agent-config.mjs'

test('loadDeployment accepts 0.0.0.0, ::, LAN/Tailscale hostnames, publicUrl and built CLI selection', async () => {
  const baseline = await loadDeployment()
  const root = await mkdtemp(join(tmpdir(), 'pa-cfg-'))
  const cfgPath = join(root, 'cfg.json')
  const prev = process.env.PERSONAL_AGENT_CONFIG

  try {
    for (const host of ['127.0.0.1', '0.0.0.0', '::', 'raspberrypi.local', 'pi.tail1234.ts.net']) {
      await writeFile(cfgPath, JSON.stringify({
        dshSource: baseline.dshSource,
        dshHome: join(root, 'home'),
        workspace: join(root, 'ws'),
        runtimeMode: 'auto',
        web: { host, port: 4381, publicUrl: 'https://pi.tail1234.ts.net:4381' },
      }))
      process.env.PERSONAL_AGENT_CONFIG = cfgPath
      const loaded = await loadDeployment()
      assert.equal(loaded.web.host, host)
      assert.equal(loaded.web.publicUrl, 'https://pi.tail1234.ts.net:4381')
      assert(Array.isArray(loaded.cliArgs) && loaded.cliArgs.length >= 1)
    }

    assert.deepEqual(resolveDshCliArgs(baseline.dshSource, 'source'), ['--import', 'tsx/esm', 'apps/cli/src/bin.ts'])
    assert.deepEqual(resolveDshCliArgs(baseline.dshSource, 'built'), ['apps/cli/lib/bin.js'])

    await writeFile(cfgPath, JSON.stringify({
      dshSource: baseline.dshSource,
      dshHome: join(root, 'home'),
      workspace: join(root, 'ws'),
      web: { host: 'bad host with spaces', port: 4381 },
    }))
    process.env.PERSONAL_AGENT_CONFIG = cfgPath
    await assert.rejects(loadDeployment(), /valid IP address or hostname/)
  } finally {
    if (prev === undefined) delete process.env.PERSONAL_AGENT_CONFIG
    else process.env.PERSONAL_AGENT_CONFIG = prev
  }
})
