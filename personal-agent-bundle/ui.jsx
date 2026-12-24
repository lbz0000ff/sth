const { useState, useEffect, useRef } = React

const states = {
  starting: '准备中',
  running: '进行中',
  cancelling: '取消中',
  completed: '已完成',
  cancelled: '已取消',
  failed: '未成功',
  interrupted: '已中断',
}

const active = task => ['starting', 'running', 'cancelling'].includes(task.state)

const paths = {
  search: 'M19 10.5a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-2.4 5.7 5 5',
  menu: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM10 4v16',
  theme: 'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  tasks: 'M9 5h11M9 12h11M9 19h11M3 5l1 1 2-2M3 12l1 1 2-2M3 19l1 1 2-2',
  topics: 'M5 4a1.5 1.5 0 0 1 1.5-1.5h11A1.5 1.5 0 0 1 19 4v17l-7-4-7 4zM9 8h6',
  work: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8 4v16m4-11 3 3-3 3',
  close: 'M6 6l12 12M6 18 18 6',
  back: 'M20 12H4m7-7-7 7 7 7',
  attach: 'M20 11 11 20a6 6 0 0 1-8-8L13 2a4 4 0 0 1 6 6L9 18a2 2 0 0 1-3-3l9-9',
  check: 'm4 13 5 5L20 6',
  next: 'm9 5 7 7-7 7',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4l2.8 2',
  unfold: 'm7 10 5 5 5-5',
  fold: 'm17 14-5-5-5 5',
  devices: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-5v3h3m-8 0h5M16 11h4a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z',
}

function Icon({ name }) {
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function periodOfHour(h) {
  if (h < 6) return '凌晨'
  if (h < 11) return '上午'
  if (h < 14) return '中午'
  if (h < 18) return '下午'
  return '晚间'
}

function formatChapterLabel(ts) {
  const d = new Date(ts)
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diffDays = Math.round((startOfToday - startOfDay) / 86400000)
  const period = periodOfHour(d.getHours())
  const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
  if (diffDays === 0) return '今天 · ' + period + ' ' + hm
  if (diffDays === 1) return '昨天 · ' + WEEKDAYS[d.getDay()] + ' ' + period
  return (d.getMonth() + 1) + '月' + d.getDate() + '日 · ' + WEEKDAYS[d.getDay()] + ' ' + period
}

function formatScheduleTime(row) {
  if (row.scheduledAt) {
    const d = new Date(row.scheduledAt)
    const now = new Date()
    const sameDay = d.toDateString() === now.toDateString()
    const tmr = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toDateString() === d.toDateString()
    const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
    if (sameDay) return '今天 ' + hm
    if (tmr) return '明天 ' + hm
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm
  }
  if (row.time) return '每天 ' + row.time.slice(0, 5)
  return '待触发'
}

function Control({ name, label, active: isActive, quiet, onClick, children }) {
  return (
    <button
      className={quiet ? 'pa-control pa-control-quiet' : 'pa-control'}
      type="button"
      title={label}
      aria-label={label}
      data-active={isActive || undefined}
      onClick={onClick}
    >
      <Icon name={name} />
      {children}
    </button>
  )
}

function ReturnHome({ usePersonal, home }) {
  const workbench = usePersonal(s => s.mode === 'workbench')
  return workbench ? <span className="pa-return"><Control name="back" label="个人对话" onClick={home} /></span> : null
}

function Navigation(props) {
  const state = props.usePersonal(s => s)
  const { mode, tasks, drafts, schedules, agentName, connection, dialog, error } = state
  const chat = mode === 'chat'
  const [mood, label] = consoleStatus(state)
  const unread = tasks.filter(t => t.unread).length
  const working = tasks.some(active) || schedules.some(s => s.status === 'active')
  const [reading, setReading] = useState(false)
  const [keyboard, setKeyboard] = useState(false)

  useEffect(() => {
    if (!chat) return
    const viewport = window.visualViewport
    function measure() {
      const port = document.querySelector('[data-conversation-variant="main"] [data-conversation-scroll]')
      setReading(Boolean(port && port.scrollHeight - port.clientHeight - port.scrollTop > 48))
      setKeyboard(Boolean(viewport && window.innerHeight - viewport.height > 140 && viewport.scale === 1))
    }
    function onScroll(e) {
      if (e.target.matches?.('[data-conversation-variant="main"] [data-conversation-scroll]')) {
        const port = e.target
        setReading(port.scrollHeight - port.clientHeight - port.scrollTop > 48)
      }
    }
    const frame = requestAnimationFrame(measure)
    document.addEventListener('scroll', onScroll, true)
    viewport?.addEventListener('resize', measure)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('scroll', onScroll, true)
      viewport?.removeEventListener('resize', measure)
    }
  }, [chat, state.main, Boolean(state.progress), connection])

  const open = kind => props.dialog({ kind })
  const items = [
    ['search', '搜索对话'],
    ['tasks', '后台任务', unread],
    ['topics', '话题备忘录', drafts.length],
    ['work', '工作台'],
    ['theme', '设置'],
  ]
  const choose = kind => kind === 'work' ? props.workbench() : open(kind)
  const badge = (kind, count) => count ? <b>{count}</b> :
    kind === 'tasks' && working ? <i className="pa-dock-dot" aria-hidden="true" /> : null

  return (
    <>
      <style>{stylesheet}</style>
      <nav className="personal-nav" aria-label="个人助手">
        {chat ? <>
          <div className="pa-rail">
            <Control name="menu" label="展开菜单" onClick={() => open('menu')}>
              {(unread > 0 || drafts.length > 0 || working) && <i className="pa-dock-dot" aria-hidden="true" />}
            </Control>
            {items.map(([kind, title, count]) => (
              <Control key={kind} name={kind} label={title} active={dialog?.kind === kind || kind === 'tasks' && dialog?.kind === 'detail'} onClick={() => choose(kind)}>
                {badge(kind, count)}
              </Control>
            ))}
          </div>
          <div className="pa-identity" data-reading={reading || undefined} data-keyboard={keyboard || undefined}>
            <button type="button" className="pa-brand" aria-label="助手状态" title={label} onClick={() => open('status')}>
              <Terminal mood={mood} />
              <span className="pa-presence" role="status" data-ready={connection === 'ready'}>{label}</span>
            </button>
          </div>
        </> : (
          <button className="pa-brand" type="button" aria-label="个人对话" onClick={props.home}>
            <Icon name="back" />返回个人对话
          </button>
        )}
      </nav>
      {error && <button className="pa-error" role="alert" onClick={props.home}>{error}</button>}
      {chat && dialog && (
        <Panel {...props} key={dialog.id ?? dialog.kind} view={dialog} tasks={tasks}>
          {dialog.kind === 'menu' && items.map(([kind, title, count]) => (
            <button key={kind} className="pa-menu-item" onClick={() => choose(kind)}>
              <Icon name={kind} />{kind === 'tasks' ? '后台任务与提醒' : title}{badge(kind, count)}
            </button>
          ))}
          {dialog.kind === 'status' && (
            <div className="pa-status">
              <Terminal mood={mood} detail />
              <strong>{agentName}</strong>
              {state.progress ? <LiveBusy activity={state.activity} progress={state.progress} /> : <p>{label === agentName ? '在线' : label}</p>}
              <button className="pa-menu-item" onClick={() => open('tasks')}>
                <Icon name="tasks" />任务与提醒
                <small>{tasks.filter(active).length} 进行中 · {unread} 未读</small>
              </button>
              <button className="pa-menu-item" onClick={() => open('topics')}>
                <Icon name="topics" />话题备忘录<small>{drafts.length} 待确认</small>
              </button>
              <button className="pa-menu-item" onClick={() => open('theme')}><Icon name="theme" />设置</button>
            </div>
          )}
        </Panel>
      )}
    </>
  )
}

function InlineTasks({ usePersonal, useChat, turn, dialog, sessionId, toggleTurnFold }) {
  const turnInfoJson = useChat(chat => {
    const recalledNodes = chat.locations.getTurn(turn.turn)
      .map(key => chat.nodes.get(key))
      .filter(node => node?.kind === 'context' && node.data.source?.kind === 'personal-topic')
      .map(node => {
        const { topicId: id, topicTitle: title, topicVersion: version } = node.data.source
        return { id, title, version }
      })
    const order = chat.timeline?.turnOrder ?? []
    const idx = order.indexOf(turn.turn)
    const lastTurn = order.at(-1) ?? turn.turn
    let nextStart = null
    if (idx >= 0 && idx + 1 < order.length) {
      const nextKeys = chat.locations.getTurn(order[idx + 1])
      for (const k of nextKeys) {
        const n = chat.nodes.get(k)
        const tLoc = n?.location?.turn
        if (tLoc?.start?.time) { nextStart = tLoc.start.time; break }
      }
    }
    return JSON.stringify({ recalledNodes, lastTurn, nextStart })
  })
  const { recalledNodes: recalled, lastTurn, nextStart } = React.useMemo(() => JSON.parse(turnInfoJson), [turnInfoJson])
  const blocks = turn.data.get('turn-tail')?.closing?.blocks
  const fullText = React.useMemo(
    () => (blocks ?? []).filter(b => b.kind === 'text').map(b => b.text).join('').trim(),
    [blocks],
  )
  const anchorRef = useRef(null)
  const { tasks, drafts, unfoldedTurns, main, mode } = usePersonal(s => s)

  const isHistoricalLong = fullText.length >= 680 && turn.turn < lastTurn - 1
  const isUnfolded = Boolean(unfoldedTurns?.[turn.turn])
  const shouldFold = mode === 'chat' && main === sessionId && isHistoricalLong && !isUnfolded

  useEffect(() => {
    const tailEl = anchorRef.current?.closest('[data-turn-tail]')
    if (!tailEl) return
    const flowRoot = tailEl.closest('[data-chat-flow]')
    if (!flowRoot) return
    const responses = [...flowRoot.querySelectorAll('[data-chat-group-part="response"]')]
    // Walk backwards from tailEl's flow item to find this turn's response block
    let cursor = tailEl.closest('[data-chat-flow-kind]')?.previousElementSibling
    let targetResp = null
    while (cursor) {
      if (cursor.getAttribute('data-chat-flow-kind') === 'user' || cursor.querySelector('[data-turn-tail]')) break
      const candidate = cursor.matches?.('[data-chat-group-part="response"]')
        ? cursor
        : cursor.querySelector?.('[data-chat-group-part="response"]')
      if (candidate) targetResp = candidate
      cursor = cursor.previousElementSibling
    }
    void responses
    if (!targetResp) return
    if (shouldFold) targetResp.setAttribute('data-pa-folded', 'true')
    else targetResp.removeAttribute('data-pa-folded')
    return () => { targetResp.removeAttribute('data-pa-folded') }
  }, [shouldFold, turn.turn])

  if (mode !== 'chat' || main !== sessionId) return null

  const thisTime = turn.end?.time ?? turn.start?.time ?? null
  let nextChapter = null
  if (thisTime && nextStart) {
    const crossDay = new Date(thisTime).toDateString() !== new Date(nextStart).toDateString()
    const longGap = nextStart - thisTime >= 4 * 3600 * 1000
    if (crossDay || longGap) nextChapter = formatChapterLabel(nextStart)
  }

  function capture() {
    dialog({ kind: 'topics', draft: fullText, origin: turn.turn })
  }

  return (
    <>
      <span ref={anchorRef} className="pa-tail-probe" aria-hidden="true" />
      {isHistoricalLong && (
        <button
          type="button"
          className="pa-fold-toggle"
          onClick={() => toggleTurnFold(turn.turn, !isUnfolded)}
        >
          <Icon name={isUnfolded ? 'fold' : 'unfold'} />
          <span>{isUnfolded ? '收起长文' : '展开全文 · 约 ' + Math.round(fullText.length / 10) * 10 + ' 字'}</span>
        </button>
      )}
      {drafts.filter(d => d.turn === turn.turn).map(d => (
        <button key={d.id} className="pa-recall pa-recall-draft" onClick={() => dialog({ kind: 'topics', draftId: d.id })}>
          <Icon name="topics" />核对草稿 · {d.alias}
        </button>
      ))}
      {recalled.length > 0 && (
        <button className="pa-recall" onClick={() => dialog({ kind: 'topics', recalled })}>
          <Icon name="topics" />
          <span>已接续{recalled.every(t => t.title) ? ' · ' + recalled.map(t => t.title).join('、') : recalled.length + ' 个话题'}</span>
        </button>
      )}
      {fullText.length > 0 && (
        <button className="pa-save" title="存为话题" aria-label="存为话题" onClick={capture}>
          <Icon name="topics" />
        </button>
      )}
      {tasks.filter(t => t.originTurn === turn.turn).map(t => (
        <button key={t.id} className="pa-inline" data-state={t.state} onClick={() => dialog({ kind: 'detail', id: t.id })}>
          <span className="pa-inline-badge"><Icon name={t.state === 'completed' ? 'check' : 'tasks'} /></span>
          <span className="pa-inline-main">
            <span className="pa-inline-row">
              <strong>{t.label}</strong>
              <small>{states[t.state]}<Duration task={t} /></small>
            </span>
            {t.preview && <span className="pa-inline-preview">{t.preview}</span>}
          </span>
          <Icon name="next" />
        </button>
      ))}
      {nextChapter && (
        <div className="pa-chapter" aria-hidden="true">
          <span>{nextChapter}</span>
        </div>
      )}
    </>
  )
}

const activityText = {
  web_search: '正在联网查找…',
  web_fetch: '正在阅读网页…',
  read: '正在阅读文件…',
  read_image: '正在查看图片…',
  glob: '正在查找文件…',
  grep: '正在检索内容…',
  personal_task: '正在安排后台任务…',
  propose_topic: '正在拟写备忘…',
  schedule_create: '正在安排提醒…',
  schedule_edit: '正在更新提醒…',
  schedule_list: '正在查看计划…',
  schedule_view: '正在查看计划…',
}

function LiveBusy({ activity, progress }) {
  const [now, setNow] = useState(Date.now)
  const startedAt = progress?.startedAt
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [startedAt])
  const label = activityText[activity] ?? '正在思考与整理回复…'
  const seconds = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0
  const steps = progress?.steps ?? 0
  const doneTools = progress?.completedTools ?? 0
  const parts = []
  if (steps > 1) parts.push('第 ' + steps + ' 步')
  else if (doneTools > 0) parts.push('已完成 ' + doneTools + ' 项操作')
  if (seconds >= 2) parts.push(seconds < 60 ? seconds + ' 秒' : Math.floor(seconds / 60) + ' 分 ' + (seconds % 60) + ' 秒')
  return (
    <span role="status" className="pa-busy">
      <i className="pa-busy-dot" aria-hidden="true" />
      <span>{label}{parts.length ? ' · ' + parts.join(' · ') : ''}</span>
    </span>
  )
}

function Attach({ usePersonal, useSession }) {
  const activity = usePersonal(s => s.activity)
  const progress = usePersonal(s => s.progress)
  const running = useSession(s => s.running)
  const chat = usePersonal(s => s.mode === 'chat')
  if (!chat) return null
  return (
    <>
      <button
        className="pa-control pa-attach"
        aria-label="添加附件"
        type="button"
        onClick={e => e.currentTarget.closest('[data-composer-card]')?.querySelector('input[type=file]')?.click()}
      >
        <Icon name="attach" />
      </button>
      {running && <LiveBusy activity={activity} progress={progress} />}
    </>
  )
}

function Notice({ usePersonal, useSession, dialog, resume, sessionId }) {
  const { tasks, topicHints, schedules, main, mode } = usePersonal(s => s)
  const running = useSession(s => s.running)
  const [hidden, setHidden] = useState('')
  const [hideAmbient, setHideAmbient] = useState(false)
  if (main !== sessionId || mode !== 'chat') return null

  const unread = tasks.filter(t => t.unread)
  const t = unread[0]
  if (t && hidden !== t.id) {
    return (
      <div className="pa-notice" role="status">
        <button onClick={() => dialog(unread.length > 1 ? { kind: 'tasks' } : { kind: 'detail', id: t.id })}>
          <Icon name={t.state === 'completed' ? 'check' : 'tasks'} />
          <span>{unread.length > 1 ? unread.length + ' 条任务更新' : t.label + ' · ' + states[t.state]}</span>
          <strong>查看</strong>
        </button>
        <Control name="close" label="稍后查看" onClick={() => setHidden(t.id)} />
      </div>
    )
  }

  if (running || hideAmbient) return null
  const activeSchedules = (schedules ?? []).filter(s => s.status === 'active')
  const topHint = (topicHints ?? [])[0]
  const nextSched = activeSchedules[0]
  if (!topHint && !nextSched) return null

  return (
    <div className="pa-ambient">
      {topHint && (
        <button type="button" className="pa-ambient-chip" onClick={() => resume(topHint.alias)}>
          <Icon name="topics" />
          <span>接着聊 · {topHint.alias}{topHint.summary ? '（' + topHint.summary.slice(0, 18) + (topHint.summary.length > 18 ? '…' : '') + '）' : ''}</span>
        </button>
      )}
      {nextSched && (
        <button type="button" className="pa-ambient-chip" onClick={() => dialog({ kind: 'tasks' })}>
          <Icon name="clock" />
          <span>{formatScheduleTime(nextSched)} · {nextSched.title}</span>
        </button>
      )}
      <button type="button" className="pa-ambient-close" aria-label="收起快捷提示" title="收起" onClick={() => setHideAmbient(true)}>
        <Icon name="close" />
      </button>
    </div>
  )
}

function matchesQuery(query, ...fields) {
  const norm = value => (value ?? '').normalize('NFKC').toLowerCase()
  return !query.trim() || norm(fields.join('\n')).includes(norm(query.trim()))
}

function ScheduleSection({ schedules, request }) {
  const [busyId, setBusyId] = useState('')
  if (!schedules?.length) return null
  async function act(row, action, extra = {}) {
    setBusyId(row.id)
    try {
      await request({ action, id: row.id, expectedUpdatedAt: row.updatedAt, ...extra })
    } catch {}
    finally { setBusyId('') }
  }
  return (
    <section className="pa-schedule-section">
      <div className="pa-section-label">定时与提醒</div>
      {schedules.map(row => {
        const paused = row.status !== 'active'
        const locked = busyId === row.id
        return (
          <div className="pa-schedule-card" key={row.id} data-paused={paused || undefined}>
            <div className="pa-schedule-head">
              <Icon name="clock" />
              <div className="pa-schedule-meta">
                <strong>{row.title}</strong>
                <small>{paused ? '已暂停' : formatScheduleTime(row)}</small>
              </div>
            </div>
            <div className="pa-schedule-actions">
              <button type="button" disabled={locked} onClick={() => act(row, 'schedule-toggle', { resume: paused })}>
                {paused ? '恢复' : '暂停'}
              </button>
              <button type="button" disabled={locked} onClick={() => act(row, 'schedule-delete')}>
                取消提醒
              </button>
            </div>
          </div>
        )
      })}
    </section>
  )
}

function TaskList({ tasks, dialog, view, usePersonal, request }) {
  const schedules = usePersonal(s => s.schedules)
  const [query, setQuery] = useState(view.query ?? '')
  const [filter, setFilter] = useState(view.filter ?? 'all')
  const items = tasks.filter(task => matchesQuery(query, task.label) &&
    (filter === 'all' || (filter === 'active' ? active(task) : task.unread)))
    .sort((a, b) => Number(active(b)) - Number(active(a)) || Number(b.unread) - Number(a.unread))

  return (
    <>
      <ScheduleSection schedules={schedules} request={request} />
      {schedules?.length > 0 && <div className="pa-section-label">后台委托记录</div>}
      {!tasks.length ? (
        <p>还没有后台任务。试试说「帮我在后台整理一份资料」。</p>
      ) : (
        <>
          {(tasks.length >= 5 || query) && (
            <input type="search" className="pa-search" aria-label="搜索任务" placeholder="搜索任务名称" value={query} onChange={e => setQuery(e.target.value)} />
          )}
          {(tasks.length >= 3 || filter !== 'all') && (
            <div className="pa-filter">
              {Object.entries({ all: '全部', active: '进行中', unread: '未读' }).map(([key, label]) => (
                <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>
              ))}
            </div>
          )}
          {!items.length && <p>{query ? '没找到匹配的任务。' : filter === 'unread' ? '没有未读更新。' : '目前没有进行中的任务。'}</p>}
          {items.map(t => (
            <button className="pa-item" key={t.id} onClick={() => dialog({ kind: 'detail', id: t.id, query, filter })}>
              <span>{t.unread && <i aria-label="未读" />}{t.label}</span>
              {t.preview && <div className="pa-item-preview">{t.preview}</div>}
              <small>{states[t.state]} · {new Date(t.updatedAt).toLocaleString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small>
            </button>
          ))}
        </>
      )}
    </>
  )
}

function Panel(props) {
  const { dialog, view, tasks } = props
  const ref = useRef(null)
  const isModal = ['theme', 'menu', 'status'].includes(view.kind)
  const detail = view.kind === 'detail'
  const topics = view.kind === 'topics'
  const theme = props.useTheme(s => s.preference)
  const palette = props.usePersonal(s => s.palette)
  const agentName = props.usePersonal(s => s.agentName)

  function close() {
    dialog(null)
  }

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (isModal) {
      if (!el.open) el.showModal()
      return () => { if (el.open) el.close() }
    }
    const onKeyDown = event => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault()
        event.stopPropagation()
        dialog(null)
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [isModal, dialog])

  return (
    <>
      {!isModal && <div className="pa-sheet-mask" aria-hidden="true" onClick={close} />}
      <dialog
        ref={ref}
        open={isModal ? undefined : true}
        className={isModal ? 'pa-dialog pa-modal' : 'pa-dialog pa-drawer'}
        data-panel={view.kind}
        aria-labelledby="pa-heading"
        onCancel={event => { event.preventDefault(); close() }}
        onClick={e => {
          if (!isModal || e.target !== ref.current) return
          const r = e.target.getBoundingClientRect()
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
        }}
      >
        <header>
          {detail && <Control name="back" label="所有任务" onClick={() => dialog({ kind: 'tasks', filter: view.filter, query: view.query })} />}
          <h2 id="pa-heading">
            {view.kind === 'menu' ? '个人助手' : view.kind === 'status' ? '助手状态' : view.kind === 'theme' ? '设置' : view.kind === 'search' ? '搜索对话' : topics ? '话题备忘录' : detail ? '任务详情' : '任务与提醒'}
          </h2>
          <Control name="close" label="关闭" onClick={close} />
        </header>
        <div className="pa-body">
          {['menu', 'status'].includes(view.kind) ? props.children : view.kind === 'theme' ? (
            <div className="pa-themes">
              <div className="pa-section-label">伙伴称呼</div>
              <div className="pa-name-presets">
                {['个人助手', '小默', 'Dot', 'Muse'].map(preset => (
                  <button
                    key={preset}
                    type="button"
                    className="pa-name-chip"
                    aria-pressed={agentName === preset}
                    onClick={() => props.setAgentName(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <form className="pa-name-form" onSubmit={e => e.preventDefault()}>
                <input
                  type="text"
                  aria-label="自定义伙伴称呼"
                  maxLength={16}
                  key={agentName}
                  defaultValue={agentName}
                  placeholder="给它起个名字…"
                  onBlur={e => props.setAgentName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }}
                />
              </form>
              <div className="pa-section-label">明暗模式</div>
              {Object.entries({ system: '跟随系统', light: '浅色', dark: '深色' }).map(([value, label]) => (
                <button className="pa-item" aria-pressed={theme === value} key={value} onClick={() => props.setTheme(value)}>
                  {label}{theme === value && <Icon name="check" />}
                </button>
              ))}
              <div className="pa-section-label">色彩风格</div>
              <div className="pa-palette-grid">
                {[
                  ['warm', '温润暖纸', '手账陪伴风 · 柔和护眼'],
                  ['sky', '清爽晴空', '清透冷白风 · 明快干练'],
                ].map(([value, label, desc]) => (
                  <button
                    key={value}
                    type="button"
                    className="pa-palette-card"
                    data-palette-choice={value}
                    aria-pressed={palette === value}
                    onClick={() => props.setPalette(value)}
                  >
                    <span className="pa-palette-swatch" aria-hidden="true" />
                    <strong>{label}</strong>
                    <small>{desc}</small>
                  </button>
                ))}
              </div>
              <AlertSetting alerts={props.alerts} />
              <section className="pa-pairing-setting">
                <div className="pa-section-label">多端接入</div>
                <button type="button" className="pa-item pa-pairing-btn" onClick={props.openPairing}>
                  <span className="pa-pairing-label"><Icon name="devices" />多端扫码与设备配对</span>
                  <Icon name="next" />
                </button>
                <p className="pa-subtitle">打开登录链接、手机扫码与新设备配对审批，让手机、平板与电脑共享同一条主对话。</p>
              </section>
            </div>
          ) : view.kind === 'search' ? (
            <History {...props} />
          ) : topics ? (
            <Topics {...props} />
          ) : detail ? (
            <Detail key={view.id} {...props} task={tasks.find(t => t.id === view.id)} />
          ) : (
            <TaskList {...props} />
          )}
        </div>
      </dialog>
    </>
  )
}

function AlertSetting({ alerts }) {
  const [value, setValue] = useState(() => alerts.status())
  const [busy, setBusy] = useState(false)
  const enabled = value === 'on' || value === 'failed'
  const insecureRemote = typeof window !== 'undefined' && !window.isSecureContext
  const hint = {
    off: '网页保持打开并切到后台时，提醒你查看新结果。通知不显示任务名称和内容。',
    on: '网页在后台运行时提醒。关闭页面后无法通知。',
    denied: '浏览器已阻止通知。可以在浏览器的网站设置中调整。',
    unavailable: insecureRemote
      ? '当前通过非加密局域网地址访问，浏览器限制了系统通知；改用本机回环或 Tailscale HTTPS 地址即可开启。'
      : '当前浏览器不支持桌面提醒，仍可在对话中查看任务更新。',
    failed: '此浏览器未能显示通知。对话内的任务更新仍可使用。',
  }
  return (
    <section className="pa-alert-setting">
      <div className="pa-section-label">通知提醒</div>
      <button
        className="pa-item"
        role="switch"
        aria-label="桌面提醒"
        aria-checked={enabled}
        disabled={busy || value === 'unavailable' || value === 'denied'}
        onClick={async () => {
          setBusy(true)
          try { setValue(await alerts.toggle()) } finally { setBusy(false) }
        }}
      >
        桌面提醒<span>{enabled ? '已开启' : '未开启'}</span>
      </button>
      <p className="pa-subtitle">{hint[value]}</p>
    </section>
  )
}

function History({ request, jump }) {
  const input = useRef(null)
  const [page, setPage] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { input.current?.focus() }, [])
  async function search(more) {
    const query = more ? page.query : input.current.value.trim()
    if (busy || !query) return
    setError('')
    setBusy(true)
    try {
      const result = await request({ action: 'search', query, ...(more ? { before: page.before } : {}) })
      setPage({ query, items: more ? [...page.items, ...result.items] : result.items, before: result.before })
    } catch { setError('暂时无法查找，请重试。') }
    finally { setBusy(false) }
  }
  return (
    <>
      <form className="pa-search-form" onSubmit={e => { e.preventDefault(); void search(false) }}>
        <input ref={input} type="search" aria-label="搜索主对话" placeholder="输入原话中的关键词" maxLength={100} required readOnly={busy} onChange={() => { setPage(null); setError('') }} />
        <button className="pa-solid" disabled={busy}>查找</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {!page && !busy && <small>搜索你和助手的消息，按时间从近到远排列。</small>}
      {page && !page.items.length && !busy && <p>{page.before ? '这一段里没有找到。' : '没有找到相关消息，试试更短的关键词。'}</p>}
      {page?.items.map(hit => (
        <button
          className="pa-item"
          key={hit.originSeq}
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try { if (!await jump(hit)) setError('这段记录暂时无法定位。') }
            catch { setError('跳转失败，请重试。') }
            finally { setBusy(false) }
          }}
        >
          <small>{hit.role === 'user' ? '我' : '助手'} · 第 {hit.originTurn} 轮 · {new Date(hit.time).toLocaleDateString('zh-CN')}</small>
          <div className="pa-hit">{hit.snippet}</div>
        </button>
      ))}
      {busy && <p role="status">正在读取记录…</p>}
      {page?.before && <div className="pa-actions"><button disabled={busy} onClick={() => search(true)}>继续查找更早的记录</button></div>}
    </>
  )
}

function Duration({ task }) {
  const start=task.resumedAt??task.createdAt
  const [now, setNow] = useState(Date.now)
  const live = active(task)
  useEffect(() => {
    if (!live || !start) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [live, start])
  if (!start) return null
  const seconds = Math.max(0, Math.floor(((live ? now : Date.parse(task.updatedAt)) - Date.parse(start)) / 1000))
  return <> · {!live && !seconds ? '不到 1 秒' : seconds < 60 ? seconds + ' 秒' : Math.floor(seconds / 60) + ' 分 ' + (seconds % 60) + ' 秒'}</>
}

function Detail({ task, request, jump, worker, dialog }) {
  const [extra,setExtra]=useState('')
  const [delivery,setDelivery]=useState('')
  const submission=useRef(null)
  const [copied, setCopied] = useState('')
  const [info, setInfo] = useState(null)
  const [message, setMessage] = useState('')
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    if (task) {
      request({ action: 'detail', id: task.id }).then(result => {
        if (!live) return
        setInfo(result)
        setMessage('')
      }).catch(() => live && setMessage('无法加载结果'))
    }
    return () => { live = false }
  }, [task?.id, task?.state, task?.attempt, retry])
  useEffect(() => {
    if (!info || active(info) || !task?.unread || task.attempt!==info.attempt) return
    let sent = false
    const mark = () => {
      if (sent || document.visibilityState !== 'visible') return
      sent = true
      request({ action: 'seen', id: info.id, attempt:info.attempt }).catch(() => setMessage('未能同步已读状态'))
    }
    mark()
    document.addEventListener('visibilitychange', mark)
    return () => document.removeEventListener('visibilitychange', mark)
  }, [info, task?.unread, task?.attempt])
  if (!task) return <p>暂时找不到这条任务。</p>
  return (
    <>
      <h3>{task.label}</h3>
      <small>{states[task.state]}{task.attempt>1 && ' · 第 '+task.attempt+' 次执行'}<Duration task={task} /> · {new Date(task.updatedAt).toLocaleString('zh-CN')}</small>
      {info?.result && (
        <div className="pa-actions pa-result-tools">
          <button onClick={async () => {
            try { await navigator.clipboard.writeText(info.result); setCopied('已复制') }
            catch { setCopied('请选中文字复制') }
          }}>{copied || (info.truncated ? '复制预览' : '复制结果')}</button>
          <button onClick={() => dialog({ kind: 'topics', draft: info.result, taskLabel: task.label, origin: task.originTurn })}>结果存为话题</button>
        </div>
      )}
      <p className="pa-result">
        {active(task) ? '可以继续聊天，任务结束后会在这里提醒你。' :
          task.state === 'cancelled' ? '已停止这项任务。' :
          task.state === 'interrupted' ? '服务重启时任务尚未结束。请先查看执行过程，再决定是否重试。' :
          task.state === 'failed' ? '这项任务没能完成。可以查看执行过程，了解停在哪一步。' :
          info?.result || (info && !active(info) ? '暂无文字结果。' : '正在读取…')}
      </p>
      {info?.truncated && <small>这里只显示前 6,000 字，完整内容见执行过程。</small>}
      {task.state === 'failed' && info?.detail && <details><summary>错误详情</summary><p>{info.detail}</p></details>}
      {info?.previousResult && <details><summary>上一次结果</summary><p>{info.previousResult}</p></details>}
      {['running','completed','interrupted','failed'].includes(task.state) && (
        <form onSubmit={async e=>{
          e.preventDefault()
          const text=extra.trim()
          if(!text || busy)return
          if(submission.current?.text!==text)submission.current={text,key:crypto.randomUUID()}
          setBusy(true)
          try {
            await request({action:'followup',id:task.id,...submission.current})
            submission.current=null
            setExtra('')
            setDelivery('已发给原 Worker')
          } catch {setDelivery('未确认送达，请保留原文重试或查看执行过程。')}
          finally {setBusy(false)}
        }}>
          <label>补充要求{task.followupCount>0 && ' · 已追加 '+task.followupCount+' 次'}
            <textarea rows={2} maxLength={12000} value={extra} disabled={busy}
              onChange={e=>{setExtra(e.target.value);setDelivery('')}} placeholder="沿用这项任务的上下文…" />
          </label>
          <div className="pa-actions"><button type="submit" className="pa-solid" disabled={!extra.trim()||busy}>
            {active(task)?'追加要求':'继续任务'}
          </button><small role="status">{delivery}</small></div>
        </form>
      )}
      <div className="pa-actions">
        {task.originTurn != null && <button onClick={async () => { if (!await jump(task)) setMessage('暂时未找到对应的历史消息') }}>回到发起处</button>}
        <button onClick={() => worker(task)}>查看执行过程</button>
        {active(task) && (
          <button disabled={busy} onClick={async () => {
            setBusy(true)
            try { await request({ action: 'cancel', id: task.id }) } catch { setMessage('取消失败，请重试') }
            finally { setBusy(false) }
          }}>取消任务</button>
        )}
      </div>
      {message && <p role="alert">{message} <button onClick={() => setRetry(retry + 1)}>重试</button></p>}
    </>
  )
}

function Topics({ request, resume, view }) {
  const [data, setData] = useState(null)
  const [edit, setEdit] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const recalled = view.recalled ?? []
  const ids = recalled.map(item => item.id)
  const visible = (data?.topics ?? []).filter(t => matchesQuery(query, ...t.aliases, t.decision, t.openQuestion, t.nextStep))
  const drafts = (data?.drafts ?? []).filter(t => matchesQuery(query, t.alias, t.decision, t.openQuestion, t.nextStep))

  function review(draft, catalog) {
    const normalized = text => text.normalize('NFKC').toLowerCase()
    const previous = catalog.topics.find(item => item.aliases.some(a => normalized(a) === normalized(draft.alias)))
    setEdit({
      id: previous?.id ?? 'draft-' + draft.id,
      version: previous?.version ?? 1,
      aliases: previous?.aliases ?? [draft.alias],
      decision: draft.decision,
      nextStep: draft.nextStep ?? previous?.nextStep,
      openQuestion: draft.openQuestion ?? previous?.openQuestion,
      source: '主对话第 ' + draft.turn + ' 轮，用户确认',
      draftId: draft.id,
      previous: previous?.decision,
    })
  }

  async function load(params = { action: 'topics' }) {
    setBusy(true)
    try {
      const result = await request(params)
      if (result.error) {
        setMessage(result.error === 'conflict' ? '其他设备已更新。请复制改动后重新加载。' : result.error === 'alias' ? '这个短语已属于其他话题，请换一个更具体的短语。' : '话题已达容量上限。')
        return
      }
      setData(result)
      if (params.action === 'save') setQuery('')
      const pending = result.drafts.find(item => item.id === view.draftId)
      if (!data && pending) review(pending, result)
      else if (!data && view.draft) {
        const label = view.taskLabel?.trim()
        const aliases = label && label.length >= 3 && label.length <= 96 && !/[,，\n]/.test(label) ? [label] : []
        const source = label ? '后台任务 · ' + label : '主对话第 ' + view.origin + ' 轮'
        setEdit({ id: 'topic-' + crypto.randomUUID(), version: 1, aliases, decision: view.draft.slice(0, 600), source: source + '，用户确认' })
      } else setEdit(null)
      setMessage('')
    } catch { setMessage('读写失败，请检查连接或话题格式。') }
    finally { setBusy(false) }
  }

  useEffect(() => { void load() }, [])

  function save(e) {
    e.preventDefault()
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    const aliases = [...new Set(fields.aliases.split(/[，,\n]/).map(a => a.trim()).filter(Boolean))]
    if (!aliases.length || aliases.length > 8 || aliases.some(a => a.length < 3 || a.length > 96) || !fields.decision.trim()) {
      setMessage('请填写决定，并提供 1 至 8 个触发短语，每个 3 至 96 字。')
      return
    }
    const { draftId, previous, ...record } = edit
    const topic = { ...record, ...fields, aliases, source: edit.source || '用户手工确认' }
    load({ action: 'save', topic, revision: data.revision, ...(draftId ? { draftId } : {}) })
  }

  return (
    <>
      {message && <p role="alert">{message} <button disabled={busy} onClick={() => load()}>重新加载</button></p>}
      {!data ? busy && <p>正在读取…</p> : edit ? (
        <form onSubmit={save}>
          {edit.draftId && <small>助手拟稿 · 请核对后保存。{edit.previous ? '保存会更新已有话题。' : ''}</small>}
          {edit.previous && <p>原决定 · {edit.previous}</p>}
          {view.draft && <small>选自{view.taskLabel ? '后台任务「' + view.taskLabel + '」' : '第 ' + view.origin + ' 轮回复'}{view.draft.length > 600 ? '，已截取前 600 字' : ''}。请核对后再保存。</small>}
          <label>触发短语<input name="aliases" required defaultValue={edit.aliases.join('，')} placeholder="例如：存储方案，树莓派硬盘" /></label>
          <small>聊天时提到任一短语，就能接续这条备忘录。</small>
          <label>已确定的事<textarea name="decision" required maxLength={600} defaultValue={edit.decision} /></label>
          <label>待确认的问题<textarea name="openQuestion" maxLength={400} defaultValue={edit.openQuestion} /></label>
          <label>下一步<textarea name="nextStep" maxLength={400} defaultValue={edit.nextStep} /></label>
          <div className="pa-actions">
            <button className="pa-solid" disabled={busy}>保存</button>
            <button type="button" disabled={busy} onClick={() => { setEdit(null); setMessage('') }}>取消</button>
            {!edit.draftId && data.topics.some(t => t.id === edit.id) && (
              <button type="button" disabled={busy} onClick={() => {
                if (confirm('从备忘录删除这个话题？已有聊天记录会保留。')) load({ action: 'remove', id: edit.id, revision: data.revision })
              }}>删除</button>
            )}
          </div>
        </form>
      ) : (
        <>
          {(data.topics.length + data.drafts.length >= 5 || query) && (
            <input className="pa-search" type="search" aria-label="搜索话题" placeholder="搜索短语、决定或下一步" value={query} onChange={e => setQuery(e.target.value)} />
          )}
          <button className="pa-solid" onClick={() => setEdit({ id: 'topic-' + crypto.randomUUID(), version: 1, aliases: [] })}>新建话题</button>
          {query && !drafts.length && !visible.length && <p>没找到匹配的话题。</p>}
          {drafts.map(d => (
            <article key={d.id}>
              <small>待核对 · 第 {d.turn} 轮</small>
              <h3>{d.alias}</h3>
              <p>{d.decision}</p>
              <div className="pa-actions">
                <button disabled={busy} onClick={() => review(d, data)}>核对草稿</button>
                <button disabled={busy} onClick={() => load({ action: 'dismiss', id: d.id })}>忽略</button>
              </div>
            </article>
          ))}
          {!data.topics.length && !data.drafts.length && <p>记下已确定的事、待确认的问题和下一步。下次提到触发短语，助手就能接着聊。</p>}
          {recalled.some(item => !data.topics.some(t => t.id === item.id)) && <p>本轮引用的部分话题已删除。</p>}
          {visible.sort((a, b) => Number(ids.includes(b.id)) - Number(ids.includes(a.id))).map(t => (
            <article key={t.id}>
              {ids.includes(t.id) && <small>本轮接续{recalled.find(item => item.id === t.id)?.version < t.version ? ' · 此后已更新' : ''} · 当前版本 {t.version}</small>}
              <h3>{t.aliases[0]}</h3>
              {t.aliases.length > 1 && <p className="pa-subtitle">{t.aliases.slice(1).join(' · ')}</p>}
              <p>{t.decision}</p>
              {t.source && <small>来源 · {t.source}</small>}
              {t.openQuestion && <p>待确认 · {t.openQuestion}</p>}
              {t.nextStep && <p>下一步 · {t.nextStep}</p>}
              <div className="pa-actions">
                <button onClick={() => { if (!resume(t.aliases[0])) setMessage('输入框暂不可用。') }}>接着聊</button>
                <button onClick={() => setEdit(t)}>编辑</button>
              </div>
            </article>
          ))}
        </>
      )}
    </>
  )
}
