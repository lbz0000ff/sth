const inject = ['remote', 'layout', 'sessions', 'uiWorkspace', 'slots', 'workspaces', 'conversation', 'theme']
const PALETTE_KEY = 'personal-agent:palette:v1'
const NAME_KEY = 'personal-agent:name:v1'

function readPalette() {
  try {
    return localStorage.getItem(PALETTE_KEY) === 'sky' ? 'sky' : 'warm'
  } catch {
    return 'warm'
  }
}

function readAgentName() {
  try {
    const saved = (localStorage.getItem(NAME_KEY) || '').trim()
    return saved.slice(0, 16) || '个人助手'
  } catch {
    return '个人助手'
  }
}

async function apply(ctx) {
  const controller = new AbortController()
  const { signal } = controller
  const root = document.documentElement
  const sessions = ctx.sessions.list
  const workspaces = ctx.workspaces.list
  const listeners = new Set()
  let toastSeq = 0
  let snapshot = {
    mode: 'chat',
    welcome: true,
    main: null,
    tasks: [],
    drafts: [],
    schedules: [],
    topicHints: [],
    activity: null,
    progress: null,
    palette: readPalette(),
    agentName: readAgentName(),
    unfoldedTurns: {},
    connection: 'starting',
    dialog: null,
    pendingLeave: null,
    toasts: [],
    dockOpen: false,
    activeDockTab: null,
    error: '',
  }
  const source = {
    getSnapshot: () => snapshot,
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn) },
  }

  function readDockState() {
    const sr = ctx.get('sidebarRight')
    if (!sr) return { dockOpen: false, activeDockTab: null }
    try {
      const expanded = Boolean(sr.isExpanded())
      const activeTab = expanded ? (sr.active()?.kind ?? 'dock') : null
      return { dockOpen: expanded, activeDockTab: activeTab }
    } catch {
      return { dockOpen: false, activeDockTab: null }
    }
  }

  // A previously selected workbench session may still be mounted on startup.
  // Never present its composer as the personal conversation during resolution.
  function syncSelection() {
    root.toggleAttribute('data-personal-loading', snapshot.mode === 'chat' && (!snapshot.main || selected() !== snapshot.main))
    if(root.dataset.personalPalette!==snapshot.palette)root.dataset.personalPalette = snapshot.palette
    root.toggleAttribute('data-personal-drawer', Boolean(snapshot.mode === 'chat' && snapshot.dialog && !['theme', 'menu', 'status', 'command'].includes(snapshot.dialog.kind)))
    root.toggleAttribute('data-personal-dock', Boolean(snapshot.mode === 'chat' && snapshot.dockOpen))
  }
  function update(changes) {
    if (signal.aborted) return
    snapshot = { ...snapshot, ...changes }
    if(root.dataset.personalView!==snapshot.mode)root.dataset.personalView = snapshot.mode
    syncSelection()
    for (const notify of listeners) notify()
  }
  function notify(text, tone = 'info') {
    const id = ++toastSeq
    const next = [...snapshot.toasts.slice(-2), { id, text, tone }]
    update({ toasts: next })
    setTimeout(() => {
      if (!signal.aborted) update({ toasts: snapshot.toasts.filter(item => item.id !== id) })
    }, 2600)
  }
  function dismissToast(id) {
    update({ toasts: snapshot.toasts.filter(item => item.id !== id) })
  }
  function setPalette(next) {
    const value = next === 'sky' ? 'sky' : 'warm'
    try { localStorage.setItem(PALETTE_KEY, value) } catch {}
    update({ palette: value })
  }
  function setAgentName(next) {
    const value = (next || '').trim().slice(0, 16) || '个人助手'
    try { localStorage.setItem(NAME_KEY, value) } catch {}
    update({ agentName: value })
  }
  function toggleTurnFold(turnNum, forceOpen) {
    const current = Boolean(snapshot.unfoldedTurns[turnNum])
    const nextOpen = forceOpen !== undefined ? Boolean(forceOpen) : !current
    update({ unfoldedTurns: { ...snapshot.unfoldedTurns, [turnNum]: nextOpen } })
  }
  function selected() {
    return Object.values(sessions.getSnapshot().byId).find(row => row.retainedBy.mainView > 0)?.id
  }
  // DSH measures a different set of rows in the workbench. Preserve the first
  // visible message and its pixel offset when returning to the same history.
  let bookmark
  let restoration
  const scrollport = () => document.querySelector('[data-conversation-variant="main"] [data-conversation-scroll]')
  function remember() {
    const scroll = scrollport()
    if (!scroll || selected() !== snapshot.main) return
    const edge = scroll.getBoundingClientRect().top
    const bottom = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop < 6
    let element
    if(!bottom)for(const row of scroll.querySelectorAll('[data-chat-flow-kind="user"],[data-chat-group-part="response"]')){
      const box=row.getBoundingClientRect()
      if(box.height&&box.bottom>edge){element=row;break}
    }
    bookmark = {
      key: element?.dataset.chatAnchorKey,
      offset: element ? element.getBoundingClientRect().top - edge : 0,
      top: scroll.scrollTop,
      bottom,
    }
  }
  function restore() {
    if (!bookmark) return
    const saved = bookmark
    bookmark = undefined
    restoration?.abort()
    restoration = new AbortController()
    const stop = restoration
    const lifetime = AbortSignal.any([signal, stop.signal])
    for (const event of ['pointerdown', 'wheel', 'keydown', 'touchstart']) {
      document.addEventListener(event, () => stop.abort(), { once: true, capture: true, signal: lifetime })
    }
    const until = performance.now() + 550
    let row
    const selector=saved.key && '[data-chat-anchor-key="' + CSS.escape(saved.key) + '"]'
    function adjust() {
      if (lifetime.aborted || snapshot.mode !== 'chat') return stop.abort()
      const scroll = scrollport()
      if (scroll && selected() === snapshot.main) {
        if(selector&&(!row||!scroll.contains(row)||row.dataset.chatAnchorKey!==saved.key))row=scroll.querySelector(selector)
        const target = saved.bottom ? scroll.scrollHeight - scroll.clientHeight :
          row ? scroll.scrollTop + row.getBoundingClientRect().top - scroll.getBoundingClientRect().top - saved.offset : saved.top
        if (Math.abs(scroll.scrollTop - target) > 1) {
          // Publish the restored position before the host measures the next frame.
          scroll.scrollTop = target
          scroll.dispatchEvent(new Event('scroll'))
        }
      }
      if (performance.now() < until) requestAnimationFrame(adjust)
      else stop.abort()
    }
    requestAnimationFrame(adjust)
  }
  function closeDockInChat() {
    const sr = ctx.get('sidebarRight')
    if (sr && sr.isExpanded()) {
      try { sr.toggleExpanded() } catch {}
    }
  }
  function show(mode) {
    if (mode === 'workbench' && snapshot.mode === 'chat') remember()
    if (mode === 'chat' && document.querySelector('#root [data-sidebar-drawer]:not([data-sidebar-collapsed])')) {
      ctx.layout.toggleSidebar()
    }
    update({ mode, dialog: null, pendingLeave: null, error: '', ...readDockState() })
  }
  function toggleDockTab(kind) {
    if (snapshot.mode === 'chat' && snapshot.dialog) {
      return requestLeave(() => {
        update({ dialog: null, pendingLeave: null })
        applyDockTab(kind)
      })
    }
    applyDockTab(kind)
  }
  function applyDockTab(kind) {
    const sr = ctx.get('sidebarRight')
    if (!sr) {
      show('workbench')
      return
    }
    try {
      if (snapshot.mode === 'chat') {
        ctx.layout.selectPanel(null)
      }
      const isExp = sr.isExpanded()
      const activeKind = sr.active()?.kind
      if (isExp && (!kind || activeKind === kind)) {
        sr.toggleExpanded()
      } else if (kind) {
        sr.openTab(kind)
      } else {
        sr.toggleExpanded()
      }
      setTimeout(() => update(readDockState()), 20)
    } catch {
      show('workbench')
    }
  }
  // Animate explicit navigation only. Reconciliation must stay synchronous.
  let transition
  function switchView(mode, applyView) {
    if (transition || signal.aborted) return
    if (snapshot.mode === mode || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return applyView()
    }
    root.dataset.personalSwitch = mode
    transition = document.startViewTransition(() => {
      if (!signal.aborted) applyView()
    })
    transition.ready.catch(() => {}) // A hidden tab can skip the animation.
    transition.finished.finally(() => {
      transition = null
      delete root.dataset.personalSwitch
    })
  }
  function openWorkbenchPanel(panelId = null) {
    requestLeave(() => switchView('workbench', () => {
      show('workbench')
      try { ctx.layout.selectPanel(panelId) } catch {}
    }))
  }
  const unmount = await ctx.remote.$mount(personalRemote(z))
  const api = ctx.get('remote.personal')
  async function request(data) {
    const response = await api.act(data)
    if (!response.ok) throw Error(response.error.message)
    return response.value
  }
  let opening = false
  async function openMain() {
    if (opening) return
    opening = true
    try {
      let id = snapshot.main
      if (!id || !sessions.getSnapshot().byId[id] || workspaces.getSnapshot().archivedSessionIds.includes(id)) {
        const response = await api.main()
        if (!response.ok) throw Error(response.error.message)
        id = response.value.sessionId
        const deadline = AbortSignal.any([signal, AbortSignal.timeout(15000)])
        await new Promise((resolve, reject) => {
          const stop = sessions.subscribe(check)
          function finish() { stop(); deadline.removeEventListener('abort', abort) }
          function abort() { finish(); reject(deadline.reason) }
          function check() { if (sessions.getSnapshot().byId[id]) { finish(); resolve() } }
          deadline.addEventListener('abort', abort, { once: true })
          if (deadline.aborted) abort()
          else check()
        })
      }
      if (signal.aborted) return
      update({ main: id, error: '' })
      if (snapshot.mode !== 'chat') return
      if (selected() !== id) ctx.uiWorkspace.openSession(id)
      else ctx.layout.selectPanel(null)
      restore()
    } catch (error) {
      console.error('[personal] main', error)
      update({ error: '无法打开主对话，请重试' })
    } finally { opening = false; if (!signal.aborted) syncSelection() }
  }
  function home() {
    if (snapshot.mode === 'chat' && !snapshot.error && selected() === snapshot.main && snapshot.main) {
      ctx.layout.selectPanel(null)
      return
    }
    closeDockInChat()
    show('chat')
    void openMain()
  }
  function isTopicFormDirty() {
    if (snapshot.dialog?.kind !== 'topics') return false
    const form = document.querySelector('.pa-dialog[data-panel="topics"] form')
    return Boolean(form && Array.from(form.elements).some(el => el.defaultValue != null && el.value !== el.defaultValue))
  }
  function requestLeave(proceed) {
    if (!isTopicFormDirty()) {
      update({ pendingLeave: null })
      proceed()
      return
    }
    update({ pendingLeave: { proceed } })
  }
  function confirmLeave() {
    const fn = snapshot.pendingLeave?.proceed
    update({ pendingLeave: null })
    if (fn) fn()
  }
  function cancelLeave() {
    update({ pendingLeave: null })
  }
  function dialog(value) {
    if(value?.kind==='space-extension'&&!hasExtension(value.extensionId))return
    requestLeave(() => {
      if (value && !['theme', 'menu', 'status', 'command'].includes(value.kind) && snapshot.dockOpen && innerWidth < 1440) {
        closeDockInChat()
      }
      update({ dialog: value, pendingLeave: null, ...readDockState() })
    })
  }
  document.addEventListener('keydown', event => {
    if (event.isComposing) return
    const primary = event.ctrlKey || event.metaKey
    const key = event.key.toLowerCase()
    if (snapshot.main && primary && ((event.shiftKey && key === 'f') || (!event.shiftKey && !event.altKey && key === 'k'))) {
      if (snapshot.mode === 'chat' && (!snapshot.dialog || ['search', 'command'].includes(snapshot.dialog.kind))) {
        event.preventDefault()
        const targetKind = event.shiftKey && key === 'f' ? 'search' : 'command'
        dialog(snapshot.dialog?.kind === targetKind ? null : { kind: targetKind })
      } else if (snapshot.mode === 'workbench' && !event.shiftKey && key === 'k') {
        event.preventDefault()
        home()
        setTimeout(() => update({ dialog: { kind: 'command' } }), 40)
      }
    }
  }, { signal })
  window.addEventListener('storage', event => {
    if (event.key === PALETTE_KEY) update({ palette: readPalette() })
    if (event.key === NAME_KEY) update({ agentName: readAgentName() })
    if (event.key === 'personal-agent:alerts:v1' && snapshot.connection === 'ready') alerts.sync(snapshot.tasks)
  }, { signal })
  async function jump(task) {
    if (snapshot.mode !== 'chat') {
      show('chat')
      await openMain()
    }
    const binding = ctx.sessions.binding(snapshot.main)
    const view = snapshot.dialog
    if (task.originTurn != null) toggleTurnFold(task.originTurn, true)
    const target = () => scrollport()?.querySelector('[data-chat-turn="' + task.originTurn + '"][data-chat-flow-kind="user"]')
    if (!binding) return false
    if (!target() && Number.isInteger(task.originSeq)) {
      try { await binding.session.loadThrough(task.originSeq) } catch { return false }
      for (let i = 0; i < 30 && !target() && !signal.aborted; i++) await new Promise(requestAnimationFrame)
    }
    const el = target()
    if (!el || snapshot.dialog !== view || signal.aborted) return false
    const scroll = scrollport()
    const offset = Math.max(24, Math.min(120, scroll.clientHeight / 4))
    bookmark = {
      key: el.dataset.chatAnchorKey,
      offset,
      top: scroll.scrollTop + el.getBoundingClientRect().top - scroll.getBoundingClientRect().top - offset,
    }
    update({ welcome:false, dialog: null, pendingLeave: null })
    restore()
    requestAnimationFrame(() => {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        el.querySelector('[data-message-bubble]')?.animate(
          [
            { boxShadow: '0 0 0 3px var(--pa-accent), 0 8px 24px color-mix(in srgb, var(--pa-accent) 22%, transparent)' },
            { boxShadow: '0 0 0 0px transparent, 0 0 0 transparent' },
          ],
          { duration: 1400, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        )
      }
    })
    return true
  }
  function worker(task) {
    show('workbench')
    try { ctx.uiWorkspace.openSession({ parentSessionId: snapshot.main, childSessionId: task.childSessionId, mode: 'unknown' }) }
    catch { update({ error: '暂时无法打开任务记录' }) }
  }
  function openNativeSettings(tabPattern = null) {
    update({ dialog: null, pendingLeave: null })
    setTimeout(() => {
      const mac = /Mac|iPhone|iPad/i.test(navigator.platform || '')
      document.dispatchEvent(new KeyboardEvent('keydown', {
        key: ',',
        code: 'Comma',
        ctrlKey: !mac,
        metaKey: mac,
        altKey: true,
        bubbles: true,
        cancelable: true,
      }))
      if (!tabPattern) return
      setTimeout(() => {
        const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(d => !d.classList.contains('pa-dialog'))
        for (const dlg of dialogs) {
          const tab = [...dlg.querySelectorAll('button, [role="tab"], [role="menuitem"]')]
            .find(b => tabPattern.test(b.textContent || ''))
          if (tab) { tab.click(); return }
        }
        show('workbench')
      }, 65)
    }, 20)
  }
  function openPairing() {
    openNativeSettings(/远程连接|Remote connection/i)
  }
  function openModelSettings() {
    openNativeSettings(/模型|Models/i)
  }
  function openTaskNotice(){
    if(snapshot.mode!=='chat')home()
    dialog({kind:'tasks'})
  }
  window.addEventListener('telemono:open-tasks',openTaskNotice,{signal})
  const alerts = createTaskAlerts(window,openTaskNotice)
  let lastUnread
  function publishUnread(){
    if(!root.hasAttribute('data-telemono-archive')||snapshot.connection!=='ready')return
    const ids=snapshot.tasks.filter(t=>t.unread).map(t=>t.id).sort()
    const key=JSON.stringify(ids)
    if(key===lastUnread)return
    lastUnread=key
    window.dispatchEvent(new CustomEvent('telemono:unread',{detail:ids}))
  }
  function fillPrompt(text, append = true) {
    const binding = ctx.sessions.binding(snapshot.main)
    if (!binding || selected() !== snapshot.main) return false
    const result = ctx.conversation.input.requestDraftInitialization(binding, {
      prompt: text,
      whenDraftExists: append ? 'append' : 'preserve',
    })
    if (result !== 'applied') return false
    requestAnimationFrame(() => document.querySelector('[data-conversation-variant="main"] [data-composer-input]')?.focus())
    return true
  }
  function watchBlank(id, report) {
    let current, stop
    function check() {
      const session = ctx.sessions.binding(id)?.session
      if (current !== session) {
        stop?.()
        current = session
        stop = session?.subscribe(check)
      }
      const view = session?.getSnapshot()
      report(view?.openState === 'open' && view.blank === true && !view.hasMore &&
        !view.running && !view.pendingSubmissions.length && !view.promptError)
    }
    const unsubscribe = sessions.subscribe(check)
    check()
    return () => { unsubscribe(); stop?.() }
  }
  function beginChat(event) {
    if (!snapshot.welcome || snapshot.mode !== 'chat' || snapshot.dialog) return
    if (event.target.closest?.('[data-composer-card]') && (event.type !== 'click' || event.target.closest('button[aria-busy]'))) update({welcome:false})
  }
  document.addEventListener('compositionstart', beginChat, {capture:true,signal})
  document.addEventListener('beforeinput', beginChat, {capture:true,signal})
  document.addEventListener('input', beginChat, {capture:true,signal})
  document.addEventListener('click', beginChat, {capture:true,signal})
  const face = {
    watchBlank, remember, restore,
    alerts,
    hooks: { personal: source },
    setTheme: value => ctx.theme.setTheme(value),
    setPalette,
    setAgentName,
    toggleTurnFold,
    toggleDockTab,
    openWorkbenchPanel,
    openPairing,
    openModelSettings,
    openNativeSettings: () => openNativeSettings(null),
    notify,
    dismissToast,
    confirmLeave,
    cancelLeave,
    fillPrompt,
    home,
    returnToAssistant: () => switchView('chat', home),
    workbench: () => openWorkbenchPanel(null),
    dialog,
    request,
    jump,
    worker,
    resume: alias => {
      const ok = fillPrompt(alias + '，', true)
      if (ok) update({ welcome:false, dialog: null, pendingLeave: null })
      return ok
    },
  }
  const register = (name, id, component) => ctx.slots.register({ name, id, inject: () => face }, component)
  function hasExtension(id) {
    return ctx.slots.entriesOfSlot('personal-agent.space.page').some(entry=>entry.options.key===id)
  }
  update(readDockState())
  let stopHistory
  function enableHistory(){
    publishUnread()
    if(!stopHistory&&root.hasAttribute('data-telemono-archive')){
      stopHistory=observeHistory(ctx.sessions,page=>window.dispatchEvent(new CustomEvent('telemono:history',{detail:page})))
    }
  }
  window.addEventListener('telemono:archive-ready',enableHistory,{signal})
  enableHistory()
  const disposers = [
    ()=>stopHistory?.(),
    register('sidebar.session.action', 'personal.return', AssistantLink),
    // Restricted peers without session/create have no New Session row.
    register('sidebar.footer.action', 'personal.return-fallback', AssistantLink),
    ctx.slots.register({
      name: 'conversation.input.placeholder',
      priority: 100,
      select: ({ sessionId }) => snapshot.mode === 'chat' && sessionId === snapshot.main ? true : null,
    }, () => '想说什么，慢慢来…'),
    ctx.slots.register({
      name: 'shell.overlay', id: 'personal.navigation', inject: () => face,
      children: {
        'personal-agent.space.item': { kind: 'list', scope: 'root' },
        'personal-agent.space.page': { kind: 'keyed', scope: 'root' },
      },
    }, Navigation),
    register('personal-agent.space.item', 'agenda', AgendaItem),
    ctx.slots.register({name:'personal-agent.space.page', key:'agenda', inject: () => face}, AgendaPage),
    ctx.slots.subscribe('personal-agent.space.page',()=>{
      const current=snapshot.dialog
      if(current?.kind==='space-extension'&&!hasExtension(current.extensionId))dialog(null)
    }),
    register('conversation.chat.turnTail', 'personal.task', InlineTasks),
    register('conversation.input.left', 'personal.attach', Attach),
  ]
  // Observe right-sidebar dock open/close mutations so personal chat layout tracks live files/terminal dock cleanly
  const dockObserver = new MutationObserver(() => {
    const next = readDockState()
    if (next.dockOpen !== snapshot.dockOpen || next.activeDockTab !== snapshot.activeDockTab) {
      update(next)
    }
  })
  dockObserver.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['data-rightbar-collapsed', 'data-sidebar-right-open'] })
  disposers.push(() => dockObserver.disconnect())

  let timer
  function reconcile() {
    const dock = readDockState()
    if (dock.dockOpen !== snapshot.dockOpen || dock.activeDockTab !== snapshot.activeDockTab) {
      snapshot = { ...snapshot, ...dock }
    }
    syncSelection()
    if (opening || !snapshot.main || snapshot.mode !== 'chat') return
    if (selected() && selected() !== snapshot.main) show('workbench')
    else if ((!selected() && sessions.getSnapshot().phase === 'ready') || workspaces.getSnapshot().archivedSessionIds.includes(snapshot.main)) void openMain()
  }
  function schedule() {
    if (timer === undefined) timer = setTimeout(() => { timer = undefined; reconcile() }, 30)
  }
  disposers.push(sessions.subscribe(schedule), workspaces.subscribe(schedule))
  if (ctx.layout?.panelInfo) {
    disposers.push(ctx.layout.panelInfo.subscribe(() => {
      const activeId = ctx.layout.panelInfo.getSnapshot()?.activePanelId
      if (activeId && snapshot.mode === 'chat') show('workbench')
    }))
  }
  // A verified carrier is reachable again. Interrupt only a failed generation.
  let wakeFollow
  window.addEventListener('telemono:transport-ready',()=>{
    const connection=ctx.get('connection')
    const phase=connection?.state?.getSnapshot()
    if(phase==='disconnected'||phase==='connecting')connection.reconnect()
    wakeFollow?.()
  },{signal})
  async function follow() {
    let delay = 800
    while (!signal.aborted) {
      try {
        for await (const frame of api.follow(signal)) {
          if (!snapshot.main && !opening && snapshot.mode === 'chat') void openMain()
          update({
            tasks: frame.tasks,
            activity: frame.activity,
            progress: frame.progress ?? null,
            drafts: frame.drafts ?? [],
            schedules: frame.schedules ?? [],
            topicHints: frame.topicHints ?? [],
            connection: 'ready',
          })
          publishUnread()
          alerts.sync(frame.tasks)
          delay = 800
        }
      } catch (error) {
        if (!signal.aborted && snapshot.connection !== 'offline') console.warn('[personal] follow', error)
      }
      if (signal.aborted) return
      update({ connection: 'offline', activity: null, progress: null })
      await new Promise(resolve => {
        const finish = () => { wakeFollow=undefined;clearTimeout(handle); signal.removeEventListener('abort', finish); resolve() }
        wakeFollow=finish
        const handle = setTimeout(finish, delay)
        signal.addEventListener('abort', finish, { once: true })
      })
      delay = Math.min(delay * 2, 20000)
    }
  }
  void openMain()
  void follow()
  return async () => {
    alerts.close()
    controller.abort()
    transition?.skipTransition()
    clearTimeout(timer)
    for (const dispose of disposers.reverse()) dispose()
    delete root.dataset.personalView
    delete root.dataset.personalLoading
    delete root.dataset.personalPalette
    delete root.dataset.personalDrawer
    delete root.dataset.personalDock
    await unmount()
  }
}
