const { useState, useEffect, useRef, useMemo } = React

const SIDEBAR_KEY = 'personal-agent:sidebar:v1'
function readSidebarWide() {
  try { return localStorage.getItem(SIDEBAR_KEY) === 'wide' } catch { return false }
}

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
  more: 'M4 12h1m6 0h1m6 0h1',
  search: 'M19 10.5a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-2.4 5.7 5 5',
  command: 'M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3Z',
  menu: 'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM10 4v16',
  theme: 'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  panelOpen: 'M5 4.5h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Zm4 0v15M13 9l3 3-3 3',
  panelClose: 'M5 4.5h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Zm4 0v15M15 9l-3 3 3 3',
  tools: 'M14.5 6.5a4.5 4.5 0 0 0-6 5.9l-5.4 5.4a1.4 1.4 0 0 0 2 2l5.4-5.4a4.5 4.5 0 0 0 5.9-6l-2.8 2.8-2.1-.5-.5-2.1 2.8-2.8Z',
  tasks: 'M9 5h11M9 12h11M9 19h11M3 5l1 1 2-2M3 12l1 1 2-2M3 19l1 1 2-2',
  topics: 'M5 4a1.5 1.5 0 0 1 1.5-1.5h11A1.5 1.5 0 0 1 19 4v17l-7-4-7 4zM9 8h6',
  files: 'M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.2h7.5A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-10Z',
  terminal: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6Zm3.5 3.5L11 12l-3.5 2.5m5 0h4',
  work: 'M4 4h6.2v6.2H4zM13.8 4H20v6.2h-6.2zM4 13.8h6.2V20H4zM13.8 13.8H20V20h-6.2z',
  plugins: 'M12 3l2.2 4.5L19 8.3l-3.5 3.4.8 4.8L12 14.2 7.7 16.5l.8-4.8L5 8.3l4.8-.8L12 3Z',
  close: 'M6 6l12 12M6 18 18 6',
  back: 'M20 12H4m7-7-7 7 7 7',
  attach: 'M20 11 11 20a6 6 0 0 1-8-8L13 2a4 4 0 0 1 6 6L9 18a2 2 0 0 1-3-3l9-9',
  check: 'm4 13 5 5L20 6',
  copy: 'M9 9.5A1.5 1.5 0 0 1 10.5 8h7A1.5 1.5 0 0 1 19 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 9 17.5v-8ZM6.5 15H6a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 6 4h7a1.5 1.5 0 0 1 1.5 1.5V6',
  next: 'm9 5 7 7-7 7',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4l2.8 2',
  unfold: 'm7 10 5 5 5-5',
  fold: 'm17 14-5-5-5 5',
  devices: 'M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-5v3h3m-8 0h5M16 11h4a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z',
  spark: 'M12 3v3m0 12v3M3 12h3m12 0h3m-2.6-6.4-2.1 2.1M8.7 15.3l-2.1 2.1m0-12.8 2.1 2.1m6.6 6.6 2.1 2.1',
  trash: 'M4 7h16M10 11v6m4-6v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7',
  chat: 'M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z',
}

function Icon({ name, size = 19 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name] || paths.spark} />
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

function Control({ name, label, shortcut, active: isActive, quiet, tipSide, onClick, children }) {
  return (
    <button
      className={quiet ? 'pa-control pa-control-quiet' : 'pa-control'}
      type="button"
      title={tipSide ? undefined : label}
      aria-label={label}
      data-active={isActive || undefined}
      data-tip={tipSide ? label : undefined}
      data-shortcut={tipSide && shortcut ? shortcut : undefined}
      data-tip-side={tipSide || undefined}
      onClick={onClick}
    >
      <Icon name={name} />
      {children}
    </button>
  )
}

function isModalDialog(view) {
  return ['theme', 'menu', 'status', 'command'].includes(view.kind) || (view.kind === 'space-extension' && view.layout !== 'drawer')
}

function SpaceButton({ icon, label, note, count, shortcut, current, end, onClick }) {
  return (
    <button type="button" className="pa-space-item" aria-label={label} title={label} aria-current={current ? "page" : undefined} data-current={current || undefined} onClick={onClick}>
      <span className="pa-space-icon">
        <Icon name={icon}/>
        {count ? <span className="pa-space-count" aria-hidden="true">{count > 99 ? '99+' : count}</span> : null}
      </span>
      <span className="pa-space-label">{label}</span>
      {note ? <small>{note}</small> : null}
      {shortcut ? <kbd>{shortcut}</kbd> : null}
      {end ? <span className="pa-space-end"><Icon name={end} size={14}/></span> : null}
    </button>
  )
}

function StatusPill({ state, children }) {
  return (
    <span className="pa-state-pill" data-state={state}>
      <i className="pa-state-dot" aria-hidden="true" />
      <span>{states[state] ?? state}</span>
      {children}
    </span>
  )
}

function AssistantLink({ usePersonal, returnToAssistant, wide, children }) {
  const name = usePersonal(s => s.agentName)
  return <>
    {children}
    <button type="button" className="pa-assistant-link" data-wide={wide || undefined}
      aria-label={name} title={name} onClick={returnToAssistant}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" aria-hidden="true">
        <rect x="2.5" y="3.5" width="19" height="15" rx="4" />
        <path d="M8 9v1.5M16 9v1.5M10 13.5q2 1.8 4 0M7 21h10" />
      </svg>
      {wide && <span>{name}</span>}
    </button>
  </>
}

function ToastStack({ toasts, dismissToast }) {
  if (!toasts?.length) return null
  return (
    <div className="pa-toast-stack" role="status" aria-live="polite">
      {toasts.map(item => (
        <div key={item.id} className="pa-toast" data-tone={item.tone}>
          <Icon name={item.tone === 'error' ? 'close' : 'check'} size={15} />
          <span>{item.text}</span>
          <button type="button" className="pa-toast-close" aria-label="关闭提示" onClick={() => dismissToast(item.id)}>
            <Icon name="close" size={13} />
          </button>
        </div>
      ))}
    </div>
  )
}

function DeskScene() {
  return (<svg viewBox="0 0 510 244" aria-hidden="true"><defs><pattern id="paHatch" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 4 4 0" stroke="#76664d" strokeWidth=".7"/></pattern></defs>
<circle cx="264" cy="120" r="100" fill="#f1d6af"/><path d="M111 81h85M139 88h42M336 58h50m-37 7h50" stroke="#fff7e6" strokeWidth="3"/><g fill="none" stroke="#574d3d" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"><path d="M34 211h442M74 217h91m173 3h77"/><ellipse cx="266" cy="211" rx="137" ry="8" fill="url(#paHatch)" stroke="none"/>
<path d="M116 169q-10-43-29-65m28 63q0-59 24-87m-24 77q13-31 41-33m-42 25q-6-16-31-18"/><g fill="#77896b"><path d="M99 122q-28 0-28-31 24 3 28 31M125 108q-6-27 24-42 1 29-24 42M125 139q10-29 42-20-12 21-42 20M110 150q-29 2-37-22 25-4 37 22"/></g><path d="M91 164h48l-7 43H98z" fill="#bf7851"/><rect x="87" y="158" width="56" height="11" rx="3" fill="#dda17b"/><path d="M102 177l4 23" stroke="#f3c19f"/>
<g className="unit"><path d="M195 181h118l8 24H186z" fill="#ac9778"/><path d="M191 194h126M207 198h85"/><rect x="178" y="47" width="168" height="143" rx="17" fill="#bfab88"/><path d="M314 49h15q17 0 17 18v106q0 16-15 16h-14" fill="url(#paHatch)"/><rect x="169" y="47" width="161" height="143" rx="17" fill="#ecdfc2"/><rect x="176" y="54" width="147" height="128" rx="12" stroke="#fff6df"/><rect x="185" y="64" width="130" height="88" rx="14" fill="#ac997d"/><path d="M199 72q50-5 102 0 9 1 9 12v48q0 11-10 12-50 5-101 0-9-2-9-12V84q0-10 9-12" fill="#293e39"/><path d="M199 97V86q0-6 7-6h19" stroke="#647466" strokeWidth="3"/><g className="eyes" fill="#f9d995" stroke="none"><rect x="226" y="98" width="8" height="18" rx="4"/><rect x="266" y="98" width="8" height="18" rx="4"/></g><path d="M244 120q6 6 13 0" stroke="#f9d995" strokeWidth="3"/><path d="M188 168h38m-38 5h38"/><circle cx="303" cy="169" r="5" fill="#d67644" className="light"/><path d="M278 169h10" strokeWidth="4"/><path d="M196 45q33-5 81 0" stroke="#f8efdb"/><path d="M181 204h145l7 6H174z" fill="#f6e9ce"/></g>
<path d="M360 172h45v19q0 19-20 19h-5q-20 0-20-19z" fill="#fbf5df"/><path d="M405 177q22-4 14 12-3 6-14 7" strokeWidth="4"/><path d="M361 181h43" stroke="#a0472d" strokeWidth="4"/><path className="steam" d="M376 159c-13-14 13-14 0-30m14 30c-11-12 10-18 1-27" stroke="#ab9477"/><path d="M367 98v14m-7-7h14m10-20v7m-4-3h8" stroke="#a95b38"/></g></svg>)
}

function Evening({ state, dialog, showAssistant }) {
  const { drafts, tasks, progress, schedules, connection } = state
  const updates = tasks.filter(t => t.unread)
  const task = updates[0] || tasks.find(active)
  const reminder = schedules.find(row => row.status === 'active')
  let headline = '我在呢。', text = '', action, run
  if (connection !== 'ready') {
    headline = connection === 'offline' ? '连接断开了。' : '正在连接…'
    text = '连上后会自动更新。'
  } else if (drafts.length) {
    headline = '这件事，要记下来吗？'
    text = drafts[0].alias
    action = '核对备忘'
    run = () => dialog({ kind: 'topics', draftId: drafts[0].id })
  } else if (updates.length) {
    headline = updates.length > 1 ? `${updates.length} 条任务更新` : task.state === 'completed' ? '你等的结果到了。' : `任务${states[task.state] || '有更新'}。`
    text = task.label
    action = '看看结果'
    run = () => dialog(updates.length > 1 ? { kind: 'tasks', filter: 'unread' } : { kind: 'detail', id: task.id })
  } else if (task || progress) {
    headline = '我还在忙这件事。'
    text = task?.label || ''
    if (task) { action = '看看进展'; run = () => dialog({kind:'detail', id:task.id}) }
  }
  return <section className="pa-evening">
    <div className="pa-rest-content">
    <button className="pa-scene" aria-label="查看助手状态" onClick={showAssistant}><DeskScene /></button>
    <h1>{headline}</h1>
    {text && <p>{text}</p>}
    {action && <button className="pa-next" onClick={run}>{action}　→</button>}
    {reminder && connection === 'ready' && <button className="pa-reminder" onClick={() => dialog(agendaView)}>{formatScheduleTime(reminder)} · {reminder.title}</button>}
    </div>
  </section>
}

function AgendaItem({ open, activeId }) {
  return <SpaceButton icon="clock" current={activeId==="agenda"} label="提醒一览" end="next" onClick={() => open('agenda', '提醒一览', 'drawer')} />
}
const agendaView = {kind:'space-extension',extensionId:'agenda',title:'提醒一览',layout:'drawer'}
function AgendaPage({ usePersonal, onClose, request, notify }) {
  const rows = usePersonal(s => s.schedules)
  return <section className="pa-agenda"><h2>我的提醒</h2>
    {!rows.length && <p>还没有提醒。试着在对话里说「明早九点提醒我取快递」。</p>}
    <ScheduleSection schedules={rows} request={request} notify={notify} />
    <button className="pa-next" onClick={onClose}>返回</button>
  </section>
}

function AssistantJournal({ state, mood, label, dialog }) {
  const [tab, select] = useState('动态')
  const groups = new Map()
  const today = new Date(), yesterday = new Date()
  yesterday.setDate(today.getDate()-1)
  for (const task of [...state.tasks].sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt))) {
    const date = new Date(task.updatedAt)
    const day = date.toDateString() === today.toDateString() ? '今天' :
      date.toDateString() === yesterday.toDateString() ? '昨天' : date.toLocaleDateString('zh-CN')
    if (!groups.has(day)) groups.set(day, [])
    groups.get(day).push(task)
  }
  return <>
    <div className="pa-portrait">
      <Terminal mood={mood} detail />
      <strong>{state.agentName}</strong>
      <span data-connected={state.connection === 'ready'}>{label === state.agentName ? '已连接' : label}</span>
      {state.progress && <LiveBusy activity={state.activity} progress={state.progress} />}
    </div>
    <div className="pa-journal-tabs">{['动态','记忆','提醒'].map(name=>
      <button key={name} aria-pressed={tab===name} onClick={()=>select(name)}>{name}</button>)}</div>
    <div className="pa-journal" key={tab}>
      {tab==='动态' && <>
        {!groups.size && <p>暂时没有任务动态。</p>}
        {[...groups].map(([day,rows])=><details open key={day}><summary>{day}</summary>
          {rows.map(task=><button key={task.id} onClick={()=>dialog({kind:'detail',id:task.id})}>
            <i data-live={active(task) || task.unread || undefined}><Icon name={active(task)?'clock':task.state==='completed'?'check':'tasks'} size={16}/></i>
            <span>{task.label}<small>{states[task.state]}{task.unread?' · 未读':''}</small></span>
            <time>{new Date(task.updatedAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})}</time>
          </button>)}
        </details>)}
      </>}
      {tab==='记忆' && <>
        {state.drafts.map(d=><button key={d.id} onClick={()=>dialog({kind:'topics',draftId:d.id})}><Icon name="topics"/><span>{d.alias}<small>待核对</small></span></button>)}
        {state.topicHints.map(t=><button key={t.id} onClick={()=>dialog({kind:'topics',focusTopic:t.id})}><Icon name="topics"/><span>{t.alias}<small>{t.summary}</small></span></button>)}
        {!state.drafts.length && !state.topicHints.length && <p>还没有记下的事。</p>}
      </>}
      {tab==='提醒' && <>
        {!state.schedules.length && <p>暂时没有提醒。</p>}
        {state.schedules.map(row=><button key={row.id} onClick={()=>dialog(agendaView)}><Icon name="clock"/><span>{row.title}<small>{row.status==='active'?formatScheduleTime(row):'已暂停'}</small></span></button>)}
      </>}
      <button className="pa-all" onClick={()=>dialog(tab==='提醒'?agendaView:{kind:tab==='记忆'?'topics':'tasks'})}>{tab==='记忆'?'管理记忆':tab==='提醒'?'提醒一览':'查看任务'}<Icon name="next" size={14}/></button>
    </div>
  </>
}
function Navigation(props) {
  const state = props.usePersonal(s => s)
  const { mode, tasks, drafts, schedules, agentName, connection, dialog, error, dockOpen, activeDockTab, toasts } = state
  const chat = mode === 'chat'
  const [mood, label] = consoleStatus(state)
  const unread = tasks.filter(t => t.unread).length
  const runningCount = tasks.filter(active).length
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

  const [width, setWidth] = useState(window.innerWidth)
  const [rightOpen, setRightOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [wide, setWide] = useState(readSidebarWide)
  const [widePref, setWidePref] = useState(readSidebarWide)
  const overlay = width < 960 || dockOpen
  const rail = chat && width >= 960
  const paneDialog = Boolean(rail && dialog && !isModalDialog(dialog))
  const leftWide = rail && wide && !dialog && !dockOpen
  const leftDrawer = chat && !dialog && width < 960 && drawerOpen
  const left = leftWide || leftDrawer
  const right = chat && !dockOpen && rightOpen && (width >= 1200 || (!dialog && !leftWide))
  const selectedEntry = dialog?.kind === 'detail' ? 'tasks' : dialog?.kind ?? (dockOpen ? activeDockTab : 'chat')
  const paneOpen = leftWide || paneDialog
  const flight = useRef(null)
  const from = useRef(null)
  const lastPane = useRef(wide ? 'left' : 'right')
  const widePaused = useRef(false)
  const avatar = expanded => document.querySelector(expanded ? '.pa-portrait .pa-terminal' : '.pa-home-nav .pa-brand .pa-terminal')
  function saveWide(next) {
    try { localStorage.setItem(SIDEBAR_KEY, next ? 'wide' : 'rail') } catch {}
    setWidePref(next)
  }
  function setWideChoice(next) {
    props.remember()
    setWide(next)
    saveWide(next)
    widePaused.current = false
    if (next) {
      lastPane.current = 'left'
      setDrawerOpen(false)
      if (width < 1200) setRightOpen(false)
    }
    props.restore()
  }
  function toggleRight() {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = avatar(right)?.getBoundingClientRect()
    }
    props.remember()
    const next = !right
    setRightOpen(next)
    if (next) {
      lastPane.current = 'right'
      setDrawerOpen(false)
      if (width < 1200 && wide) {
        setWide(false)
        widePaused.current = true
      }
    } else if (widePaused.current) {
      widePaused.current = false
      if (widePref) setWide(true)
    }
    props.restore()
  }
  function toggleDrawer() {
    props.remember()
    const next = !drawerOpen
    setDrawerOpen(next)
    if (next) {
      lastPane.current = 'left'
      setRightOpen(false)
    }
    props.restore()
  }
  useEffect(()=>{
    const resize = () => setWidth(window.innerWidth)
    window.addEventListener('resize',resize)
    return ()=>window.removeEventListener('resize',resize)
  },[])
  useEffect(()=>{
    if (!chat) {
      setDrawerOpen(false)
      setRightOpen(false)
    }
  },[chat])
  useEffect(()=>{
    if (dialog || dockOpen) setDrawerOpen(false)
  },[dialog,dockOpen])
  useEffect(()=>{
    if (!overlay) setDrawerOpen(false)
  },[overlay])
  useEffect(()=>{
    if (width < 1200 && leftWide && right) {
      if (lastPane.current === 'right') {
        setWide(false)
        widePaused.current = true
      }
      else setRightOpen(false)
    }
    if (width >= 1200 && widePaused.current) {
      widePaused.current = false
      if (widePref) setWide(true)
    }
  },[width,leftWide,right])
  React.useLayoutEffect(()=>{
    const root = document.documentElement
    if (rail) root.setAttribute('data-pa-left', leftWide ? 'wide' : 'rail')
    else root.removeAttribute('data-pa-left')
    root.toggleAttribute('data-pa-right', Boolean(right && !overlay))
    return ()=>{ root.removeAttribute('data-pa-left'); root.removeAttribute('data-pa-right') }
  },[rail,leftWide,right,overlay])
  React.useLayoutEffect(()=>{
    const origin = from.current
    from.current = null
    const target = avatar(right)
    const layer = flight.current
    if (!origin?.width || !target || !layer) return
    const dest = target.getBoundingClientRect()
    if (!dest.width) return
    const frame = box => ({transform:'translate('+box.left+'px,'+box.top+'px) scale('+box.width/100+')'})
    layer.hidden = false
    target.style.visibility = 'hidden'
    const motion = layer.animate([frame(origin),frame(dest)],{duration:300,easing:'cubic-bezier(.22,.74,.24,1)'})
    const finish = () => { layer.hidden = true; target.style.removeProperty('visibility') }
    motion.onfinish = finish
    return () => { motion.cancel(); finish() }
  },[right,chat])
  useEffect(()=>{
    if (!left && !right) return
    const escape = e=>{
      if (e.key !== 'Escape' || e.isComposing) return
      if (lastPane.current === 'right' && right) return toggleRight()
      if (leftWide) return setWideChoice(false)
      if (leftDrawer) return setDrawerOpen(false)
      if (right) toggleRight()
    }
    document.addEventListener('keydown',escape)
    return ()=>document.removeEventListener('keydown',escape)
  },[left,right,leftWide,leftDrawer,wide,width])
  const open = kind => props.dialog(dialog?.kind === kind ? null : { kind })
  const pick = action => () => {
    if (leftDrawer) setDrawerOpen(false)
    action()
  }
  const closeLibrary = () => {
    if (!leftWide && !leftDrawer && !paneDialog) return
    props.remember()
    if (leftDrawer) setDrawerOpen(false)
    if (paneDialog) props.dialog(null)
    if (wide) setWide(false)
    props.restore()
  }
  const collapseSidebar = () => {
    props.remember()
    if (leftDrawer) setDrawerOpen(false)
    if (paneDialog) props.dialog(null)
    if (wide) setWide(false)
    widePaused.current = false
    if (widePref) saveWide(false)
    props.restore()
  }
  const expandSidebar = () => {
    if (dockOpen) props.toggleDockTab(activeDockTab || 'files')
    setWideChoice(true)
  }
  const [blankMain, setBlankMain] = useState(null)
  useEffect(() => {
    if (!state.main || !chat || !state.welcome) return
    return props.watchBlank(state.main, blank => setBlankMain(blank ? state.main : null))
  }, [state.main, chat, state.welcome, props.watchBlank])
  const welcome = blankMain && blankMain === state.main && state.welcome && chat && !dockOpen && !error
  const [hidden, hide] = useState('')
  const noticeId = tasks.filter(t => t.unread).map(t => t.id + ':' + t.attempt).join(',')
  return (
    <>
      <style>{stylesheet}</style>
      {chat && <div hidden ref={flight} className="pa-flight" aria-hidden="true"><Terminal mood={mood}/></div>}
      {chat && <nav className="personal-nav pa-home-nav" aria-label="个人助手">
          {!dialog && !rail && <button className="pa-space-trigger" type="button" aria-label="我的空间" aria-controls="pa-library" aria-expanded={leftDrawer} onClick={toggleDrawer}>
            <Icon name="menu" size={19} /><span>我的空间</span>
            {(unread > 0 || drafts.length > 0) && <i className="pa-space-dot" aria-hidden="true" />}
          </button>}
          {welcome && <Evening state={state} dialog={props.dialog} showAssistant={toggleRight} />}
          <div className="pa-identity" data-expanded={right || undefined} data-reading={reading || undefined} data-keyboard={keyboard || undefined}>
            <button type="button" className="pa-brand" aria-label="助手状态" title={label} aria-expanded={right} onClick={toggleRight}>
              {welcome ? <span className="pa-wordmark">{agentName}</span> : <Terminal mood={mood} />}
              <span className="pa-presence" role="status" data-ready={connection === 'ready'} data-busy={Boolean(state.progress) || undefined}>{label}</span>
            </button>

          </div>
          {!dialog && !welcome && unread > 0 && hidden !== noticeId && (
            <div className="pa-glance"><button type="button" className="pa-glance-open" onClick={() => props.dialog(unread > 1 ? { kind: 'tasks' } : { kind: 'detail', id: tasks.find(task => task.unread)?.id })}>
              <span className="pa-glance-mark" aria-hidden="true" />
              <span className="pa-glance-copy"><small>任务有更新</small><strong>{unread > 1 ? `${unread} 条任务更新` : tasks.find(task => task.unread)?.label ?? '有一件事已经完成'}</strong></span>
              <span className="pa-glance-link">看看 <Icon name="next" size={14} /></span>
            </button><Control name="close" label="稍后查看" onClick={() => hide(noticeId)} /></div>
          )}
      </nav>}
      {overlay && (leftDrawer || right) && <div className="pa-side-mask" onClick={() => leftDrawer ? setDrawerOpen(false) : toggleRight()} />}
      {(rail || leftDrawer) && <aside id="pa-library" className="pa-side pa-library" data-rail={rail && !leftWide ? 'true' : undefined} data-overlay={leftDrawer || undefined} aria-label="我的空间">
        <header>
          {leftWide || leftDrawer
            ? <>
                <span className="pa-space-title">我的空间</span>
                {leftDrawer
                  ? <Control name="close" label="关闭" onClick={()=>setDrawerOpen(false)}/>
                  : <button type="button" className="pa-space-toggle" aria-label="收起侧栏" title="收起侧栏" aria-expanded={true} onClick={collapseSidebar}><Icon name="panelClose" size={18}/></button>}
              </>
            : paneDialog
              ? <button type="button" className="pa-space-toggle" aria-label="收起侧栏" title="收起侧栏" aria-expanded={true} onClick={collapseSidebar}><Icon name="panelClose" size={18}/></button>
              : <button type="button" className="pa-space-toggle" aria-label="展开侧栏" title="展开侧栏" aria-expanded={false} onClick={expandSidebar}><Icon name="panelOpen" size={19}/></button>}
        </header>
        <SpaceButton icon="chat" current={selectedEntry==="chat"} label="主对话" onClick={closeLibrary}/>
        <SpaceButton icon="search" current={selectedEntry==="search"} label="搜索对话" shortcut="Ctrl ⇧ F" onClick={pick(()=>open('search'))}/>
        <hr className="pa-space-sep" aria-hidden="true" />
        <SpaceButton icon="topics" current={selectedEntry==="topics"} label="记住的事" note={drafts.length>0 ? drafts.length+' 待核对' : undefined} count={drafts.length} onClick={pick(()=>open('topics'))}/>
        <SpaceButton icon="tasks" current={selectedEntry==="tasks"} label="任务" note={unread?unread+' 未读':runningCount?runningCount+' 进行中':undefined} count={unread||runningCount} onClick={pick(()=>open('tasks'))}/>
              <div className="pa-space-extensions">
                {props.renderSlot('personal-agent.space.item', {
                  activeId: dialog?.extensionId,
                  open: (id, title, layout = 'page') => {
                    if (leftDrawer) setDrawerOpen(false)
                    props.dialog({ kind: 'space-extension', extensionId: id, title, layout })
                  },
                })}
              </div>
        <div className="pa-space-tools">
          <div className="pa-space-group-title">专业工具</div>
          <SpaceButton icon="files" current={selectedEntry==="files"} label="工作区文件" onClick={pick(()=>props.toggleDockTab('files'))}/>
          <SpaceButton icon="terminal" current={selectedEntry==="terminal"} label="交互终端" onClick={pick(()=>props.toggleDockTab('terminal'))}/>
        </div>
        <footer>
          <SpaceButton icon="work" label="工作区" onClick={pick(props.workbench)}/>
          <hr className="pa-space-sep" aria-hidden="true" />
          <SpaceButton icon="theme" current={selectedEntry==="theme"} label="设置" onClick={pick(()=>open('theme'))}/>
        </footer>
      </aside>}
      {right && <aside className="pa-side pa-status pa-assistant" data-overlay={overlay || undefined} aria-label="助手空间">
        <header><Control name="theme" label="设置" onClick={()=>open('theme')}/><Control name="close" label="关闭" onClick={toggleRight}/></header>
        <AssistantJournal state={state} mood={mood} label={label} dialog={props.dialog}/>
      </aside>}
      {error && <button className="pa-error" role="alert" onClick={props.home}>{error}</button>}
      {(!chat || !dialog) && <ToastStack toasts={toasts} dismissToast={props.dismissToast} />}
      {chat && dialog && (
        <Panel {...props} toasts={toasts} key={dialog.extensionId ?? dialog.id ?? dialog.kind} view={dialog} tasks={tasks}>
          {dialog.kind === 'space-extension' && props.renderSlot('personal-agent.space.page', {
            onClose: () => props.dialog(null),
          }, { entryKey: dialog.extensionId })}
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
  const { recalledNodes: recalled, lastTurn, nextStart } = useMemo(() => JSON.parse(turnInfoJson), [turnInfoJson])
  const closing = turn.data.get('turn-tail')?.closing
  const blocks = closing?.blocks
  const fullText = useMemo(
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
          <Icon name={isUnfolded ? 'fold' : 'unfold'} size={14} />
          <span>{isUnfolded ? '收起长文' : '展开全文 · 约 ' + Math.round(fullText.length / 10) * 10 + ' 字'}</span>
        </button>
      )}
      {drafts.filter(d => d.turn === turn.turn).map(d => (
        <button key={d.id} className="pa-recall pa-recall-draft" onClick={() => dialog({ kind: 'topics', draftId: d.id })}>
          <Icon name="topics" size={15} />
          <span>核对草稿 · {d.alias}</span>
        </button>
      ))}
      {recalled.length > 0 && (
        <button className="pa-recall" onClick={() => dialog({ kind: 'topics', recalled })}>
          <Icon name="topics" size={15} />
          <span>已接续{recalled.every(t => t.title) ? ' · ' + recalled.map(t => t.title).join('、') : recalled.length + ' 个话题'}</span>
        </button>
      )}
      {fullText.length > 0 && (
        <button className="pa-save pa-msg-action" title="存为话题" aria-label="存为话题" onClick={capture}>
          <Icon name="topics" size={15} />
        </button>
      )}
      {tasks.filter(t => t.originTurn === turn.turn).map(t => (
        <button key={t.id} className="pa-inline" data-state={t.state} onClick={() => dialog({ kind: 'detail', id: t.id })}>
          <span className="pa-inline-badge">
            <Icon name={t.state === 'completed' ? 'check' : t.state === 'failed' ? 'close' : 'tasks'} size={16} />
          </span>
          <span className="pa-inline-main">
            <span className="pa-inline-row">
              <strong>{t.label}</strong>
              <StatusPill state={t.state}><Duration task={t} /></StatusPill>
            </span>
            {t.preview && <span className="pa-inline-preview">{t.preview}</span>}
          </span>
          <Icon name="next" size={16} />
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

// Share a clock across running tasks. No timer while hidden or idle.
const clockListeners=new Set()
let clockTimer
function syncClock(){
  clearInterval(clockTimer)
  if(!clockListeners.size||document.hidden)return
  const tick=()=>{
    const now=Date.now()
    for(const listener of clockListeners)listener(now)
  }
  tick()
  clockTimer=setInterval(tick,1000)
}
function useVisibleNow(enabled){
  const [now,setNow]=useState(Date.now)
  useEffect(() => {
    if(!enabled)return
    clockListeners.add(setNow)
    if(clockListeners.size===1){
      document.addEventListener('visibilitychange',syncClock)
      syncClock()
    }
    return ()=>{
      clockListeners.delete(setNow)
      if(!clockListeners.size){
        clearInterval(clockTimer)
        document.removeEventListener('visibilitychange',syncClock)
      }
    }
  },[enabled])
  return now
}
function LiveBusy({ activity, progress }) {
  const startedAt = progress?.startedAt
  const now=useVisibleNow(Boolean(startedAt))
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
      <span className="pa-shimmer-text">{label}</span>
      {parts.length > 0 && <span className="pa-busy-meta">{' · ' + parts.join(' · ')}</span>}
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
        title="添加图片或文件"
        type="button"
        onClick={e => e.currentTarget.closest('[data-composer-card]')?.querySelector('input[type=file]')?.click()}
      >
        <Icon name="attach" size={18} />
      </button>
      {running && <LiveBusy activity={activity} progress={progress} />}
    </>
  )
}

function matchesQuery(query, ...fields) {
  const norm = value => (value ?? '').normalize('NFKC').toLowerCase()
  return !query.trim() || norm(fields.join('\n')).includes(norm(query.trim()))
}

function ScheduleSection({ schedules, request, notify }) {
  const [busyId, setBusyId] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState('')
  if (!schedules?.length) return null
  async function act(row, action, extra = {}) {
    setBusyId(row.id)
    try {
      await request({ action, id: row.id, expectedUpdatedAt: row.updatedAt, ...extra })
      if (action === 'schedule-delete') notify?.('已取消提醒')
      else notify?.(extra.resume ? '提醒已恢复' : '提醒已暂停')
    } catch {
      notify?.('操作未生效，请重试', 'error')
    } finally {
      setBusyId('')
      setConfirmDeleteId('')
    }
  }
  return (
    <section className="pa-schedule-section">
      <div className="pa-section-label">定时与提醒</div>
      {schedules.map(row => {
        const paused = row.status !== 'active'
        const locked = busyId === row.id
        const confirming = confirmDeleteId === row.id
        return (
          <div className="pa-schedule-card" key={row.id} data-paused={paused || undefined}>
            <div className="pa-schedule-head">
              <span className="pa-schedule-icon"><Icon name="clock" size={16} /></span>
              <div className="pa-schedule-meta">
                <strong>{row.title}</strong>
                <small>{paused ? '已暂停' : formatScheduleTime(row)}</small>
              </div>
            </div>
            <div className="pa-schedule-actions">
              {confirming ? (
                <>
                  <button type="button" className="pa-danger-btn" disabled={locked} onClick={() => act(row, 'schedule-delete')}>
                    确认取消
                  </button>
                  <button type="button" disabled={locked} onClick={() => setConfirmDeleteId('')}>
                    保留
                  </button>
                </>
              ) : (
                <>
                  <button type="button" disabled={locked} onClick={() => act(row, 'schedule-toggle', { resume: paused })}>
                    {paused ? '恢复' : '暂停'}
                  </button>
                  <button type="button" className="pa-quiet-danger" disabled={locked} onClick={() => setConfirmDeleteId(row.id)}>
                    取消提醒
                  </button>
                </>
              )}
            </div>
          </div>
        )
      })}
    </section>
  )
}

function TaskList({ tasks, dialog, view, usePersonal, request, notify }) {
  const [query, setQuery] = useState(view.query ?? '')
  const [filter, setFilter] = useState(view.filter ?? 'all')
  const items = tasks.filter(task => matchesQuery(query, task.label) &&
    (filter === 'all' || (filter === 'active' ? active(task) : task.unread)))
    .sort((a, b) => Number(active(b)) - Number(active(a)) || Number(b.unread) - Number(a.unread))

  return (
    <>
      {!tasks.length ? (
        <div className="pa-empty">
          <Icon name="tasks" size={26} />
          <p>还没有后台任务。试试在对话里说「帮我在后台整理一份资料」。</p>
        </div>
      ) : (
        <>
          {(tasks.length >= 5 || query) && (
            <input type="search" className="pa-search" aria-label="搜索任务" placeholder="搜索任务名称…" value={query} onChange={e => setQuery(e.target.value)} />
          )}
          {(tasks.length >= 3 || filter !== 'all') && (
            <div className="pa-segmented" role="group" aria-label="任务筛选">
              {Object.entries({ all: '全部', active: '进行中', unread: '未读' }).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>
              ))}
            </div>
          )}
          {!items.length && <p className="pa-empty-hint">{query ? '没找到匹配的任务。' : filter === 'unread' ? '没有未读更新。' : '目前没有进行中的任务。'}</p>}
          <div className="pa-card-list">
            {items.map(t => (
              <button className="pa-item pa-task-card" data-state={t.state} key={t.id} onClick={() => dialog({ kind: 'detail', id: t.id, query, filter })}>
                <div className="pa-task-card-top">
                  <span className="pa-task-title">{t.unread && <i aria-label="未读" />}{t.label}</span>
                  <StatusPill state={t.state} />
                </div>
                {t.preview && <div className="pa-item-preview">{t.preview}</div>}
                <small>{states[t.state]} · {new Date(t.updatedAt).toLocaleString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</small>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}

function CommandPalette(props) {
  const { tasks, dialog, request, jump, resume, workbench, toggleDockTab, setPalette, setTheme, openPairing, openModelSettings, notify, usePersonal, useTheme } = props
  const state = usePersonal(s => s)
  const theme = useTheme(s => s.preference)
  const inputRef = useRef(null)
  const [query, setQuery] = useState('')
  const [catalog, setCatalog] = useState(null)
  const [chatHits, setChatHits] = useState([])
  const [searchingChat, setSearchingChat] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)

  useEffect(() => {
    inputRef.current?.focus()
    let live = true
    request({ action: 'topics' }).then(res => { if (live && !res.error) setCatalog(res) }).catch(() => {})
    return () => { live = false }
  }, [])

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) {
      setChatHits([])
      setSearchingChat(false)
      return
    }
    let live = true
    setSearchingChat(true)
    const timer = setTimeout(() => {
      request({ action: 'search', query: q }).then(res => {
        if (live) setChatHits((res.items ?? []).slice(0, 6))
      }).catch(() => {}).finally(() => { if (live) setSearchingChat(false) })
    }, 180)
    return () => { live = false; clearTimeout(timer) }
  }, [query])

  const actions = useMemo(() => {
    const list = [
      {
        id: 'act-files',
        group: '工作空间与工具',
        icon: 'files',
        title: state.dockOpen && state.activeDockTab === 'files' ? '收起工作区文件树' : '在侧栏打开工作区文件树',
        meta: '同屏浏览代码与文档',
        keywords: 'files 文件 目录 代码 预览',
        run: () => { dialog(null); toggleDockTab('files') },
      },
      {
        id: 'act-terminal',
        group: '工作空间与工具',
        icon: 'terminal',
        title: state.dockOpen && state.activeDockTab === 'terminal' ? '收起交互终端' : '在侧栏打开交互终端',
        meta: '同屏执行命令与查看输出',
        keywords: 'terminal 终端 命令行 shell bash pwsh',
        run: () => { dialog(null); toggleDockTab('terminal') },
      },
      {
        id: 'act-workbench',
        group: '工作空间与工具',
        icon: 'work',
        title: '进入工作区（会话与执行轨迹）',
        meta: '查看多会话、工具调用树与扩展管理',
        keywords: 'workbench 工作台 轨迹 trajectory 插件',
        run: () => workbench(),
      },
      {
        id: 'act-search',
        group: '个人助手',
        icon: 'search',
        title: '打开完整历史消息检索',
        meta: 'Ctrl+Shift+F · 支持分页回溯全部对话',
        keywords: 'search 搜索 查找 历史 记录',
        run: () => dialog({ kind: 'search' }),
      },
      {
        id: 'act-new-topic',
        group: '个人助手',
        icon: 'topics',
        title: '新建或管理话题备忘录',
        meta: `${(catalog?.topics?.length ?? 0)} 条已存 · ${state.drafts.length} 条待核对`,
        keywords: 'topic 话题 备忘 记忆 新建',
        run: () => dialog({ kind: 'topics' }),
      },
      {
        id: 'act-tasks',
        group: '个人助手',
        icon: 'tasks',
        title: '查看后台任务与定时提醒',
        meta: `${tasks.filter(active).length} 进行中 · ${tasks.filter(t => t.unread).length} 未读`,
        keywords: 'tasks 任务 后台 提醒 定时',
        run: () => dialog({ kind: 'tasks' }),
      },
      {
        id: 'act-palette',
        group: '外观与偏好',
        icon: 'spark',
        title: state.palette === 'sky' ? '切换至「温润暖纸」风格' : '切换至「清爽晴空」风格',
        meta: state.palette === 'sky' ? '手账陪伴风 · 象牙暖壳终端' : '清透冷白风 · 冰蓝终端',
        keywords: 'palette 配色 主题 暖纸 晴空 warm sky',
        run: () => {
          const next = state.palette === 'sky' ? 'warm' : 'sky'
          setPalette(next)
          notify(next === 'warm' ? '已切换至「温润暖纸」' : '已切换至「清爽晴空」')
          dialog(null)
        },
      },
      {
        id: 'act-dark',
        group: '外观与偏好',
        icon: 'theme',
        title: theme === 'dark' ? '切换为浅色模式' : '切换为深色模式',
        meta: `当前：${theme === 'system' ? '跟随系统' : theme === 'dark' ? '深色' : '浅色'}`,
        keywords: 'dark light 明暗 深色 浅色 夜间',
        run: () => {
          const next = document.body.hasAttribute('data-ds-dark-theme') ? 'light' : 'dark'
          setTheme(next)
          notify(next === 'dark' ? '已切换至深色模式' : '已切换至浅色模式')
          dialog(null)
        },
      },
      {
        id: 'act-models',
        group: '外观与偏好',
        icon: 'theme',
        title: '模型与提供商配置',
        meta: '管理 API 密钥与默认模型',
        keywords: 'model 模型 api deepseek 设置',
        run: () => openModelSettings(),
      },
      {
        id: 'act-pairing',
        group: '外观与偏好',
        icon: 'devices',
        title: '多端扫码与设备配对',
        meta: '连接手机、平板或远程浏览器',
        keywords: 'pair 扫码 手机 多端 远程 连接',
        run: () => openPairing(),
      },
    ]
    return list.filter(a => matchesQuery(query, a.title, a.meta, a.keywords))
  }, [query, state.dockOpen, state.activeDockTab, state.palette, state.drafts.length, theme, tasks, catalog])

  const matchedTasks = useMemo(
    () => tasks.filter(t => matchesQuery(query, t.label, t.preview)).slice(0, query.trim() ? 6 : 3),
    [tasks, query],
  )

  const matchedTopics = useMemo(
    () => (catalog?.topics ?? []).filter(t => matchesQuery(query, ...t.aliases, t.decision, t.nextStep)).slice(0, query.trim() ? 6 : 3),
    [catalog, query],
  )

  const entries = useMemo(() => {
    const all = []
    for (const hit of chatHits) {
      all.push({
        id: 'chat-' + hit.originSeq,
        group: '对话历史匹配',
        icon: 'chat',
        title: hit.snippet,
        meta: `${hit.role === 'user' ? '我' : '助手'} · 第 ${hit.originTurn} 轮`,
        run: () => { void jump(hit) },
      })
    }
    for (const t of matchedTasks) {
      all.push({
        id: 'task-' + t.id,
        group: '后台任务',
        icon: t.state === 'completed' ? 'check' : 'tasks',
        title: t.label,
        meta: states[t.state] + (t.preview ? ' · ' + t.preview.slice(0, 28) : ''),
        run: () => dialog({ kind: 'detail', id: t.id }),
      })
    }
    for (const topic of matchedTopics) {
      all.push({
        id: 'topic-' + topic.id,
        group: '话题备忘录（回车接着聊）',
        icon: 'topics',
        title: topic.aliases[0],
        meta: topic.decision.slice(0, 40),
        run: () => { if (!resume(topic.aliases[0])) dialog({ kind: 'topics' }) },
      })
    }
    for (const act of actions) all.push(act)
    return all
  }, [chatHits, matchedTasks, matchedTopics, actions])

  useEffect(() => { setActiveIndex(0) }, [query, entries.length])

  useEffect(() => {
    inputRef.current?.closest(".pa-cmdk")?.querySelector("[data-active]")?.scrollIntoView({ block: "nearest" })
  }, [activeIndex])

  function onKeyDown(e) {
    if (e.nativeEvent.isComposing) return
    if (e.key === "Escape") {
      e.preventDefault()
      dialog(null)
      return
    }
    if (!entries.length) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex(i => (i + 1) % entries.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex(i => (i - 1 + entries.length) % entries.length)
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault()
      entries[activeIndex]?.run()
    }
  }

  let cursor = -1
  const grouped = []
  for (const item of entries) {
    let bucket = grouped.find(g => g.group === item.group)
    if (!bucket) { bucket = { group: item.group, rows: [] }; grouped.push(bucket) }
    cursor++
    bucket.rows.push({ ...item, idx: cursor })
  }

  return (
    <div className="pa-cmdk">
      <div className="pa-cmdk-bar">
        <Icon name="search" size={18} />
        <input
          ref={inputRef}
          type="search"
          aria-label="全局指令与搜索"
          placeholder="搜索对话、任务、备忘录，或输入动作（如：文件、终端、暖纸）…"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
        />
        {searchingChat && <span className="pa-cmdk-spin" aria-hidden="true" />}
        <kbd>ESC</kbd>
      </div>
      <div className="pa-cmdk-list" role="listbox">
        {!entries.length && (
          <div className="pa-empty">
            <p>没有匹配的指令或记录，试试更简短的关键词。</p>
          </div>
        )}
        {grouped.map(section => (
          <div key={section.group} className="pa-cmdk-group">
            <div className="pa-cmdk-group-title">{section.group}</div>
            {section.rows.map(row => (
              <button
                key={row.id}
                type="button"
                role="option"
                aria-selected={row.idx === activeIndex}
                className="pa-cmdk-row"
                data-active={row.idx === activeIndex || undefined}
                onMouseEnter={() => setActiveIndex(row.idx)}
                onClick={row.run}
              >
                <span className="pa-cmdk-icon"><Icon name={row.icon} size={16} /></span>
                <span className="pa-cmdk-main">
                  <span className="pa-cmdk-title">{row.title}</span>
                  {row.meta && <small className="pa-cmdk-meta">{row.meta}</small>}
                </span>
                <Icon name="next" size={14} />
              </button>
            ))}
          </div>
        ))}
      </div>
      <footer className="pa-cmdk-foot">
        <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
        <span><kbd>↵</kbd> 执行</span>
        <span><kbd>Ctrl+Shift+F</kbd> 深度全文搜索</span>
      </footer>
    </div>
  )
}

function Panel(props) {
  const { dialog, view, tasks, confirmLeave, cancelLeave } = props
  const ref = useRef(null)
  const isCommand = view.kind === 'command'
  const isModal = isModalDialog(view)
  const detail = view.kind === 'detail'
  const topics = view.kind === 'topics'
  const theme = props.useTheme(s => s.preference)
  const palette = props.usePersonal(s => s.palette)
  const agentName = props.usePersonal(s => s.agentName)
  const pendingLeave = props.usePersonal(s => s.pendingLeave)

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
        className={isCommand ? 'pa-dialog pa-modal pa-cmdk-dialog' : isModal ? 'pa-dialog pa-modal' : 'pa-dialog pa-drawer'}
        data-panel={view.kind} data-layout={view.layout}
        aria-labelledby={isCommand ? undefined : 'pa-heading'}
        aria-label={isCommand ? '快捷指令与搜索' : undefined}
        onCancel={event => { event.preventDefault(); close() }}
        onClick={e => {
          if (!isModal || e.target !== ref.current) return
          const r = e.target.getBoundingClientRect()
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
        }}
      >
        {isCommand ? (
          <CommandPalette {...props} />
        ) : (
          <>
            <header>
              {detail && <Control name="back" label="所有任务" onClick={() => dialog({ kind: 'tasks', filter: view.filter, query: view.query })} />}
              <h2 id="pa-heading">
                {view.kind === 'menu' ? '我的空间' : view.kind === 'space-extension' ? (view.title || '扩展空间') : view.kind === 'status' ? '助手状态' : view.kind === 'theme' ? '设置' : view.kind === 'search' ? '搜索对话' : topics ? '话题备忘录' : detail ? '任务详情' : '任务'}
              </h2>
              {view.kind === 'search' && (
                <button type="button" className="pa-header-chip" onClick={() => dialog({ kind: 'command' })}>
                  <Icon name="command" size={13} />指令面板
                </button>
              )}
              <Control name="close" label="关闭" onClick={close} />
            </header>
            {pendingLeave && (
              <div className="pa-confirm-bar" role="alert">
                <span>有尚未保存的备忘录修改，确定放弃吗？</span>
                <div className="pa-confirm-actions">
                  <button type="button" className="pa-danger-btn" onClick={confirmLeave}>放弃改动</button>
                  <button type="button" onClick={cancelLeave}>继续编辑</button>
                </div>
              </div>
            )}
            <div className="pa-body">
              {['menu', 'status', 'space-extension'].includes(view.kind) ? props.children : view.kind === 'theme' ? (
                <div className="pa-themes">
                  <div className="pa-section-label">伙伴称呼</div>
                  <div className="pa-name-presets">
                    {['个人助手', '小默', 'Dot', 'Muse'].map(preset => (
                      <button
                        key={preset}
                        type="button"
                        className="pa-name-chip"
                        aria-pressed={agentName === preset}
                        onClick={() => { props.setAgentName(preset); props.notify('称呼已更新为「' + preset + '」') }}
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
                      onBlur={e => {
                        const next = e.target.value.trim()
                        if (next && next !== agentName) props.notify('称呼已更新为「' + next.slice(0, 16) + '」')
                        props.setAgentName(e.target.value)
                      }}
                      onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }}
                    />
                  </form>
                  <div className="pa-section-label">明暗外观</div>
                  <div className="pa-segmented" role="group" aria-label="明暗模式">
                    {Object.entries({ system: '跟随系统', light: '浅色', dark: '深色' }).map(([value, label]) => (
                      <button type="button" aria-pressed={theme === value} key={value} onClick={() => props.setTheme(value)}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="pa-section-label">色彩与材质风格（全局统一适用对话与工作台）</div>
                  <div className="pa-palette-grid">
                    {[
                      ['warm', '温润暖纸', '手账陪伴风 · 象牙复古机壳'],
                      ['sky', '清爽晴空', '清透冷白风 · 冰蓝灵动机壳'],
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
                    <div className="pa-section-label">系统与多端</div>
                    <div className="pa-setting-links">
                      <button type="button" className="pa-item pa-pairing-btn" onClick={props.openPairing}>
                        <span className="pa-pairing-label"><Icon name="devices" size={18} />多端扫码与设备配对</span>
                        <Icon name="next" size={16} />
                      </button>
                      <button type="button" className="pa-item pa-pairing-btn" onClick={props.openModelSettings}>
                        <span className="pa-pairing-label"><Icon name="spark" size={18} />模型与服务连接配置</span>
                        <Icon name="next" size={16} />
                      </button>
                    </div>
                    <p className="pa-subtitle">手机扫码、平板与电脑共享同一条主对话，工作台与个人页共享全部配色与会话。</p>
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
          </>
        )}
        <ToastStack toasts={props.toasts} dismissToast={props.dismissToast} />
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
    on: '网页在后台运行时静默提醒。关闭页面后无法通知。',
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
        type="button"
        className="pa-switch-row"
        role="switch"
        aria-label="桌面提醒"
        aria-checked={enabled}
        disabled={busy || value === 'unavailable' || value === 'denied'}
        onClick={async () => {
          setBusy(true)
          try { setValue(await alerts.toggle()) } finally { setBusy(false) }
        }}
      >
        <span className="pa-switch-text">
          <strong>桌面提醒</strong>
          <small>{enabled ? '已开启' : '未开启'}</small>
        </span>
        <span className="pa-switch-track" data-checked={enabled || undefined} aria-hidden="true">
          <span className="pa-switch-thumb" />
        </span>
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
        <input ref={input} type="search" aria-label="搜索主对话" placeholder="输入原话中的关键词…" maxLength={100} required readOnly={busy} onChange={() => { setPage(null); setError('') }} />
        <button className="pa-solid" disabled={busy}>查找</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {!page && !busy && <small className="pa-search-tip">搜索你和助手的消息，按时间从近到远排列（跳过工具参数与内部思考）。</small>}
      {page && !page.items.length && !busy && <p className="pa-empty-hint">{page.before ? '这一段里没有找到。' : '没有找到相关消息，试试更短的关键词。'}</p>}
      <div className="pa-card-list">
        {page?.items.map(hit => (
          <button
            className="pa-item pa-hit-card"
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
      </div>
      {busy && <p role="status" className="pa-shimmer-text">正在读取记录…</p>}
      {page?.before && <div className="pa-actions"><button disabled={busy} onClick={() => search(true)}>继续查找更早的记录</button></div>}
    </>
  )
}

function Duration({ task }) {
  const start = task.resumedAt ?? task.createdAt
  const live = active(task)
  const now=useVisibleNow(Boolean(live&&start))
  if (!start) return null
  const seconds = Math.max(0, Math.floor(((live ? now : Date.parse(task.updatedAt)) - Date.parse(start)) / 1000))
  return <span className="pa-duration"> · {!live && !seconds ? '不到 1 秒' : seconds < 60 ? seconds + ' 秒' : Math.floor(seconds / 60) + ' 分 ' + (seconds % 60) + ' 秒'}</span>
}

function Detail({ task, request, jump, worker, dialog, notify }) {
  const [extra, setExtra] = useState('')
  const [delivery, setDelivery] = useState('')
  const submission = useRef(null)
  const [copied, setCopied] = useState('')
  const copyTimer = useRef(null)
  const [info, setInfo] = useState(null)
  const [message, setMessage] = useState('')
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => () => clearTimeout(copyTimer.current), [])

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
    if (!info || active(info) || !task?.unread || task.attempt !== info.attempt) return
    let sent = false
    const mark = () => {
      if (sent || document.visibilityState !== 'visible') return
      sent = true
      request({ action: 'seen', id: info.id, attempt: info.attempt }).catch(() => setMessage('未能同步已读状态'))
    }
    mark()
    document.addEventListener('visibilitychange', mark)
    return () => document.removeEventListener('visibilitychange', mark)
  }, [info, task?.unread, task?.attempt])
  if (!task) return <p>暂时找不到这条任务。</p>
  return (
    <div className="pa-detail-view">
      <div className="pa-detail-head">
        <h3>{task.label}</h3>
        <div className="pa-detail-meta">
          <StatusPill state={task.state} />
          <small>{states[task.state]}{task.attempt > 1 && ' · 第 ' + task.attempt + ' 次执行'}<Duration task={task} /> · {new Date(task.updatedAt).toLocaleString('zh-CN')}</small>
        </div>
      </div>
      {info?.result && (
        <div className="pa-actions pa-result-tools">
          <button type="button" data-copied={copied === '已复制' || undefined} onClick={async () => {
            try {
              await navigator.clipboard.writeText(info.result)
              setCopied('已复制')
              notify?.('结果已复制到剪贴板')
              clearTimeout(copyTimer.current)
              copyTimer.current = setTimeout(() => setCopied(''), 2000)
            } catch {
              setCopied('请选中文字复制')
            }
          }}>
            <Icon name={copied === '已复制' ? 'check' : 'copy'} size={14} />
            <span>{copied || (info.truncated ? '复制预览' : '复制结果')}</span>
          </button>
          <button type="button" onClick={() => dialog({ kind: 'topics', draft: info.result, taskLabel: task.label, origin: task.originTurn })}>
            <Icon name="topics" size={14} />
            <span>结果存为话题</span>
          </button>
        </div>
      )}
      <p className="pa-result" data-state={task.state}>
        {active(task) ? '后台正在安静处理中，你可以继续在主对话聊别的，完成后会轻提示通知你。' :
          task.state === 'cancelled' ? '已停止这项任务。' :
          task.state === 'interrupted' ? '服务重启时任务尚未结束。请先查看执行过程，再决定是否继续或重试。' :
          task.state === 'failed' ? '这项任务没能完成。可以查看执行过程，了解停在哪一步。' :
          info?.result || (info && !active(info) ? '暂无文字结果。' : '正在读取…')}
      </p>
      {info?.truncated && <small>这里只显示前 6,000 字，完整内容见执行过程。</small>}
      {task.state === 'failed' && info?.detail && <details className="pa-disclosure"><summary>错误详情</summary><div className="pa-disclosure-body"><p>{info.detail}</p></div></details>}
      {info?.previousResult && <details className="pa-disclosure"><summary>上一次结果</summary><div className="pa-disclosure-body"><p>{info.previousResult}</p></div></details>}
      {['running', 'completed', 'interrupted', 'failed'].includes(task.state) && (
        <form className="pa-followup-form" onSubmit={async e => {
          e.preventDefault()
          const text = extra.trim()
          if (!text || busy) return
          if (submission.current?.text !== text) submission.current = { text, key: crypto.randomUUID() }
          setBusy(true)
          try {
            await request({ action: 'followup', id: task.id, ...submission.current })
            submission.current = null
            setExtra('')
            setDelivery('已发给原 Worker')
            notify?.('补充要求已送达原任务')
          } catch { setDelivery('未确认送达，请保留原文重试或查看执行过程。') }
          finally { setBusy(false) }
        }}>
          <label>补充要求{task.followupCount > 0 && ' · 已追加 ' + task.followupCount + ' 次'}
            <textarea rows={2} maxLength={12000} value={extra} disabled={busy}
              onChange={e => { setExtra(e.target.value); setDelivery('') }} placeholder="沿用这项任务的上下文继续交代…" />
          </label>
          <div className="pa-actions"><button type="submit" className="pa-solid" disabled={!extra.trim() || busy}>
            {active(task) ? '追加要求' : '继续任务'}
          </button><small role="status">{delivery}</small></div>
        </form>
      )}
      <div className="pa-actions pa-detail-footer">
        {task.originTurn != null && <button type="button" onClick={async () => { if (!await jump(task)) setMessage('暂时未找到对应的历史消息') }}>回到发起处</button>}
        <button type="button" onClick={() => worker(task)}>查看执行过程</button>
        {active(task) && (
          <button type="button" className="pa-quiet-danger" disabled={busy} onClick={async () => {
            setBusy(true)
            try { await request({ action: 'cancel', id: task.id }); notify?.('正在停止任务…') } catch { setMessage('取消失败，请重试') }
            finally { setBusy(false) }
          }}>取消任务</button>
        )}
      </div>
      {message && <p role="alert">{message} <button onClick={() => setRetry(retry + 1)}>重试</button></p>}
    </div>
  )
}

function Topics({ request, resume, view, notify, cancelLeave }) {
  const [data, setData] = useState(null)
  const [edit, setEdit] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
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
    setConfirmDelete(false)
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
      if (params.action === 'save') {
        setQuery('')
        cancelLeave?.()
        notify?.('话题备忘录已保存')
      } else if (params.action === 'remove') {
        cancelLeave?.()
        notify?.('话题已从备忘录移除')
      } else if (params.action === 'dismiss') {
        notify?.('已忽略该条草稿')
      }
      const focus = result.topics.find(t=>t.id===view.focusTopic)

      const pending = result.drafts.find(item => item.id === view.draftId)
      if (!data && focus) setEdit(focus)
      else if (!data && pending) review(pending, result)
      else if (!data && view.draft) {
        const label = view.taskLabel?.trim()
        const aliases = label && label.length >= 3 && label.length <= 96 && !/[,，\n]/.test(label) ? [label] : []
        const source = label ? '后台任务 · ' + label : '主对话第 ' + view.origin + ' 轮'
        setEdit({ id: 'topic-' + crypto.randomUUID(), version: 1, aliases, fromReply: true, decision: view.draft.slice(0, 600), source: source + '，用户确认' })
      } else {
        setEdit(null)
        setConfirmDelete(false)
      }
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
    const { draftId, previous, fromReply, ...record } = edit
    const topic = { ...record, ...fields, aliases, source: edit.source || '用户手工确认' }
    load({ action: 'save', topic, revision: data.revision, ...(draftId ? { draftId } : {}) })
  }

  return (
    <>
      {message && <p role="alert">{message} <button disabled={busy} onClick={() => load()}>重新加载</button></p>}
      {!data ? busy && <p className="pa-shimmer-text">正在读取…</p> : edit ? (
        <form className="pa-topic-form" onSubmit={save}>
          {edit.draftId && <div className="pa-draft-banner">助手拟稿 · 请核对后保存。{edit.previous ? '保存会更新已有话题。' : ''}</div>}
          {edit.previous && <p className="pa-prev-decision">原决定 · {edit.previous}</p>}
          {edit.fromReply && view.draft && <div className="pa-draft-banner">选自{view.taskLabel ? '后台任务「' + view.taskLabel + '」' : '第 ' + view.origin + ' 轮回复'}{view.draft.length > 600 ? '，已截取前 600 字' : ''}。请核对后再保存。</div>}
          <label>触发短语<input name="aliases" required defaultValue={edit.aliases.join('，')} placeholder="例如：存储方案，树莓派硬盘" /></label>
          <small>聊天时提到任一短语，助手就能自动召回这条备忘录。</small>
          <label>已确定的事<textarea name="decision" required maxLength={600} defaultValue={edit.decision} /></label>
          <label>待确认的问题<textarea name="openQuestion" maxLength={400} defaultValue={edit.openQuestion} placeholder="选填…" /></label>
          <label>下一步<textarea name="nextStep" maxLength={400} defaultValue={edit.nextStep} placeholder="选填…" /></label>
          {confirmDelete ? (
            <div className="pa-inline-confirm" role="alert">
              <span>从备忘录删除这个话题？（已有聊天记录会保留）</span>
              <div className="pa-actions">
                <button type="button" className="pa-danger-btn" disabled={busy} onClick={() => load({ action: 'remove', id: edit.id, revision: data.revision })}>确认删除</button>
                <button type="button" disabled={busy} onClick={() => setConfirmDelete(false)}>保留话题</button>
              </div>
            </div>
          ) : (
            <div className="pa-actions">
              <button className="pa-solid" disabled={busy}>保存</button>
              <button type="button" disabled={busy} onClick={() => { cancelLeave?.(); setEdit(null); setConfirmDelete(false); setMessage('') }}>取消</button>
              {!edit.draftId && data.topics.some(t => t.id === edit.id) && (
                <button type="button" className="pa-quiet-danger" disabled={busy} onClick={() => setConfirmDelete(true)}>
                  删除
                </button>
              )}
            </div>
          )}
        </form>
      ) : (
        <>
          <div className="pa-topics-toolbar">
            {(data.topics.length + data.drafts.length >= 5 || query) && (
              <input className="pa-search" type="search" aria-label="搜索话题" placeholder="搜索短语、决定或下一步…" value={query} onChange={e => setQuery(e.target.value)} />
            )}
            <button className="pa-solid" onClick={() => { setConfirmDelete(false); setEdit({ id: 'topic-' + crypto.randomUUID(), version: 1, aliases: [] }) }}>新建话题</button>
          </div>
          {query && !drafts.length && !visible.length && <p className="pa-empty-hint">没找到匹配的话题。</p>}
          {drafts.map(d => (
            <article key={d.id} className="pa-topic-card pa-topic-draft">
              <span className="pa-topic-badge pa-badge-amber">待核对 · 第 {d.turn} 轮</span>
              <h3>{d.alias}</h3>
              <p>{d.decision}</p>
              <div className="pa-actions">
                <button className="pa-solid" disabled={busy} onClick={() => review(d, data)}>核对草稿</button>
                <button disabled={busy} onClick={() => load({ action: 'dismiss', id: d.id })}>忽略</button>
              </div>
            </article>
          ))}
          {!data.topics.length && !data.drafts.length && (
            <div className="pa-empty">
              <Icon name="topics" size={26} />
              <p>记下已确定的事、待确认的问题和下一步。下次提到触发短语，助手就能无缝接着聊。</p>
            </div>
          )}
          {recalled.some(item => !data.topics.some(t => t.id === item.id)) && <p className="pa-empty-hint">本轮引用的部分话题已删除。</p>}
          {visible.sort((a, b) => Number(ids.includes(b.id)) - Number(ids.includes(a.id))).map(t => (
            <article key={t.id} className="pa-topic-card" data-recalled={ids.includes(t.id) || undefined}>
              {ids.includes(t.id) && (
                <span className="pa-topic-badge">
                  本轮接续{recalled.find(item => item.id === t.id)?.version < t.version ? ' · 此后已更新' : ''} · 当前版本 {t.version}
                </span>
              )}
              <h3>{t.aliases[0]}</h3>
              {t.aliases.length > 1 && <div className="pa-alias-chips">{t.aliases.slice(1).map(a => <span key={a} className="pa-alias-chip">{a}</span>)}</div>}
              <p className="pa-topic-decision">{t.decision}</p>
              {t.openQuestion && <p className="pa-topic-sub"><strong>待确认</strong> · {t.openQuestion}</p>}
              {t.nextStep && <p className="pa-topic-sub"><strong>下一步</strong> · {t.nextStep}</p>}
              {t.source && <small className="pa-topic-source">来源 · {t.source}</small>}
              <div className="pa-actions">
                <button onClick={() => { if (!resume(t.aliases[0])) setMessage('输入框暂不可用。') }}>接着聊</button>
                <button onClick={() => { setConfirmDelete(false); setEdit(t) }}>编辑</button>
              </div>
            </article>
          ))}
        </>
      )}
    </>
  )
}
