import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { loadDeployment } from './personal-agent-config.mjs'

const { dshSource, dshHome, web } = await loadDeployment()
const requireMcp = createRequire(join(dshSource, 'packages/mcp/mcp-client/package.json'))
const { McpServer } = requireMcp('@modelcontextprotocol/server')
const { serveStdio } = requireMcp('@modelcontextprotocol/server/stdio')
const { z } = requireMcp('zod')
const requireWeb = createRequire(join(dshSource, 'apps/web/package.json'))
const { chromium } = requireWeb('playwright')

const sourceFiles = ['personal.css', 'ui.jsx', 'plugin.jsx', 'remote.mjs', 'client.js', 'cordis.patch.yml']
const readOnly = { readOnlyHint: true, openWorldHint: false }
const text = value => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] })
const fail = message => ({ ...text(message), isError: true })

async function launchUrl() {
  if (!['127.0.0.1', '::1'].includes(web.host)) throw new Error('The review browser requires a loopback DSH instance')
  const origin = `http://${web.host === '::1' ? '[::1]' : web.host}:${web.port}`
  const log = await readFile(join(dshHome, 'web.stdout.log'), 'utf8')
  const candidate = [...log.matchAll(/^dsh web: (https?:\/\/\S+)/gm)].at(-1)?.[1]
  if (!candidate || new URL(candidate).origin !== origin) throw new Error('No matching startup URL for the review instance')
  return { origin, candidate }
}

async function inspect(view, viewport, scroll, focusComposer) {
  const { origin, candidate } = await launchUrl()
  const size = viewport === 'mobile' ? { width: 390, height: 844 } : { width: 1366, height: 900 }
  const browser = await chromium.launch(process.platform === 'win32' ? { channel: 'msedge' } : {})
  try {
    const page = await browser.newPage({ viewport: size, locale: 'zh-CN', reducedMotion: 'reduce' })
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
    await page.goto(candidate, { timeout: 15000 })
    const nav = page.locator('.personal-nav')
    await nav.waitFor({ timeout: 15000 })
    await page.locator('.pa-presence[data-ready=true]').waitFor({ state: 'attached', timeout: 15000 })
    if (view === 'workbench' || view === 'roundtrip') {
      if (viewport === 'mobile') await nav.getByRole('button', { name: '展开菜单' }).click()
      await page.getByRole('button', { name: '工作台', exact: true }).click()
    }
    if (view === 'roundtrip') await page.getByRole('button', { name: '个人对话', exact: true }).click()
    const activeView = view === 'workbench' ? 'workbench' : 'chat'
    await page.waitForFunction(mode => document.documentElement.dataset.personalView === mode
      && !document.documentElement.hasAttribute('data-personal-loading'), activeView, { timeout: 15000 })
    if (activeView === 'chat') await page.locator('[data-chat-flow]').first().waitFor({ timeout: 15000 })
    const scroller = page.locator('[data-conversation-scroll]').first()
    if (await scroller.count()) {
      await scroller.evaluate((el, position) => {
        el.scrollTop = (el.scrollHeight - el.clientHeight) * { top: 0, middle: 0.5, bottom: 1 }[position]
      }, scroll)
    }
    const composerInput = page.locator('[data-composer-input]').first()
    if (focusComposer && await composerInput.isVisible()) await composerInput.focus()

    const layout = await page.evaluate(() => {
      const element = selector => document.querySelector(selector)
      const visible = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible'
      const rect = selector => {
        const el = element(selector)
        if (!visible(el)) return null
        const { x, y, width, height } = el.getBoundingClientRect()
        return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
      }
      const frame = element('#root div:has(> [data-shell-overlay])')
      const scroll = element('[data-conversation-scroll]')
      return {
        view: document.documentElement.dataset.personalView,
        viewport: { width: innerWidth, height: innerHeight, overflow: document.documentElement.scrollWidth > innerWidth },
        navigation: [...document.querySelectorAll('.personal-nav button, .pa-return button')].filter(visible).map(el => ({
          label: el.getAttribute('aria-label') ?? el.textContent, pressed: el.getAttribute('aria-pressed') === 'true',
        })),
        gridColumns: frame ? getComputedStyle(frame).gridTemplateColumns : null,
        composer: rect('[data-composer-card]'),
        composerPlaceholder: element('[data-composer-placeholder]')?.textContent ?? null,
        composerFocused: !!element('[data-composer-card]:focus-within'),
        chatColumn: rect('[data-chat-flow]'),
        sessionPanel: rect('[data-session-panel]'),
        visibleComposerStats: [...document.querySelectorAll('[data-composer-stat]')].filter(visible)
          .map(el => el.getAttribute('data-composer-stat')),
        scroll: scroll ? {
          top: Math.round(scroll.scrollTop), height: scroll.scrollHeight, viewport: scroll.clientHeight,
        } : null,
      }
    })
    return text({ origin, requestedView: view, ...layout })
  } finally {
    await browser.close()
  }
}

serveStdio(() => {
  const server = new McpServer({ name: 'personal-frontend', version: '1.0.0' })
  server.registerTool('read_frontend_code', {
    description: 'Read the current source of one personal Agent frontend file from the project.',
    inputSchema: z.object({ file: z.enum(sourceFiles) }),
    annotations: readOnly,
  }, async ({ file }) => {
    try {
      return text(await readFile(new URL(`./personal-agent-bundle/${file}`, import.meta.url), 'utf8'))
    } catch {
      return fail('The requested frontend file could not be read.')
    }
  })
  server.registerTool('inspect_live_ui', {
    description: 'Open the live personal DSH page in a local browser, optionally click into Workbench or return, scroll, and inspect the visible layout. The result excludes transcript text and login data.',
    inputSchema: z.object({
      view: z.enum(['chat', 'workbench', 'roundtrip']),
      viewport: z.enum(['desktop', 'mobile']),
      scroll: z.enum(['top', 'middle', 'bottom']).default('bottom'),
      focusComposer: z.boolean().default(false),
    }),
    annotations: readOnly,
  }, async ({ view, viewport, scroll, focusComposer }) => {
    try {
      return await inspect(view, viewport, scroll, focusComposer)
    } catch {
      return fail('Could not inspect the live personal DSH UI. Check that the configured loopback profile is running and its startup log is available.')
    }
  })
  return server
})
