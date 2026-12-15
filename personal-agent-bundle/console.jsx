// One expression per visible activity. Keep the casing mounted across changes.
function consoleStatus({ activity, progress, connection, error, drafts, tasks, agentName }) {
  if (error || connection === 'offline') return ['error', error || '正在重连']
  if (connection === 'starting') return ['idle', '连接中']
  if (activity) {
    const label = activityText[activity] ?? '正在执行'
    if (['web_search', 'web_fetch', 'read', 'read_image', 'glob', 'grep'].includes(activity)) return ['search', label]
    if (activity === 'personal_task') return ['workers', label]
    if (activity === 'propose_topic') return ['memory', label]
    return ['execute', label]
  }
  if (progress?.toolError) return ['error', '操作未成功，正在处理']
  if (progress?.recalled) return ['memory', '已接续话题']
  const running = tasks.filter(active).length
  if (running) return ['workers', '进行中 ' + running]
  if (progress) return ['idle', '正在回复']
  if (drafts.length) return ['ask', '备忘待确认']
  return ['idle', agentName]
}

function gearPath(teeth, radius) {
  const points = []
  for (let i = 0; i < teeth; i++) {
    for (const [phase, offset] of [[0,-1.5], [.16,-1.5], [.28,1.5], [.62,1.5], [.74,-1.5]]) {
      const angle = (i + phase) * Math.PI * 2 / teeth
      const r = radius + offset
      points.push([Math.cos(angle) * r, Math.sin(angle) * r].join(' '))
    }
  }
  return 'M' + points.join('L') + 'Z'
}
const largeGear = gearPath(8, 10)
const smallGear = gearPath(6, 7.5)

function TerminalFace({ mood, detail }) {
  switch (mood) {
    case 'search':
      return <g fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round">
        <path d="M-14 -12H0L6 -6V12H-14Z M-8 -5H-3 M-8 1H-3"/>
        <g className="pa-lens">
          <path d="M5 5L12 12" strokeWidth="4.6"/>
          <circle r="8" fill="#194967" stroke="#ffda83"/>
        </g>
      </g>
    case 'execute':
      return <>
        <g transform="translate(-7 4)"><path className="pa-cog" d={largeGear}/><circle r="3.6" fill="#112c44"/></g>
        <g transform="translate(8 -5)"><path className="pa-cog pa-pinion" d={smallGear}/><circle r="2.7" fill="#112c44"/></g>
      </>
    case 'workers':
      return <>
        <circle className="pa-packet" r="2.6" fill="#ffda83"/>
        {(detail ? [[-17,0,8],[12,-7,6],[21,3,6],[9,8,5]] : [[-17,0,8],[16,0,8]]).map(([x,y,r],i) =>
          <g key={i} transform={'translate(' + x + ' ' + y + ')'}>
            <g className="pa-receiver" style={{ animationDelay: i ? (0.7 + i * 0.12) + 's' : '0s' }}>
              <circle r={r}/><path d="M-2 -2v4 M2 -2v4" stroke="#15344c" strokeWidth="2.2" strokeLinecap="round"/>
            </g>
          </g>)}
      </>
    case 'memory':
      return <g className="pa-cloud"><circle cx="-15" cy="11" r="2.5"/><circle cx="-6" cy="5" r="4"/><ellipse cx="6" cy="-5" rx="12" ry="8.7"/></g>
    case 'ask':
      return <g fill="#ffdf8a">
        <path d="M-8 -6C-8 -16 10 -16 8 -6Q8 -2 3 0Q0 1 0 4" fill="none" stroke="#ffdf8a" strokeWidth="5" strokeLinecap="round"/>
        <circle cy="11" r="2.9"/>
      </g>
    case 'error':
      return <path className="pa-wave" d="M-27 0Q-24 -12 -21 0T-15 0T-9 0T-3 0T3 0T9 0T15 0T21 0T27 0" fill="none" stroke="#ff8879" strokeWidth="3.8" strokeLinecap="round"/>
    default:
      return <g className="pa-gaze"><ellipse cx="-10" rx="4.1" ry="9"/><ellipse cx="10" rx="4.1" ry="9"/></g>
  }
}

function Terminal({ mood, detail = false }) {
  const glass = React.useId()
  return (
    <svg className="pa-terminal" data-mood={mood} viewBox="0 0 100 100" aria-hidden="true">
      <defs><linearGradient id={glass} x2="0" y2="1"><stop stopColor="#214663"/><stop offset="1" stopColor="#0d2139"/></linearGradient></defs>
      <ellipse cx="50" cy="93" rx="36" ry="3.3" fill="#132d512b"/>
      <g className="pa-case" stroke="#122b49" strokeWidth={detail ? 3.1 : 3.6} strokeLinejoin="round">
        <path d="M20 84v7h11v-7m38 0v7h11v-7" fill="#274870"/>
        <path fill="#387bcc" d="M7 24Q7 12 19 10Q50 6 81 10Q93 12 93 24L94 76Q94 89 81 89Q50 91 19 89Q6 89 6 76Z"/>
        <path fill="#95cfff" d="M7 22Q7 11 19 9Q50 5 81 9Q93 11 93 22V73Q93 84 81 84Q50 86 19 84Q7 84 7 73Z"/>
        <path d="M12 24Q12 14 22 14Q51 10 78 14" stroke="#e3f6ff" fill="none" strokeLinecap="round" strokeWidth="2.6"/>
        <path fill={'url(#' + glass + ')'} d="M14 29Q14 19 24 18Q50 15 76 18Q86 19 86 29V53Q86 62 76 63Q50 66 24 63Q14 62 14 53Z"/>
        <g transform="translate(50 40.5)" stroke="none" fill="currentColor" color="#acfff5">
          <g className="pa-expression" key={mood}><TerminalFace mood={mood} detail={detail}/></g>
        </g>
        <circle cx="22" cy="74" r="3.8" fill={mood === 'error' ? '#ff8177' : '#ffcf66'} strokeWidth="2.2"/>
        <path d="M34 73h2m4 0h2m4 0h2m4 0h2" strokeWidth="3.2" strokeLinecap="round"/>
        <g transform="translate(75 74)"><g className="pa-dial">
          <circle r="7" fill="#f6fbff" strokeWidth="2.5"/><path d="M0 -6v5" strokeLinecap="round" strokeWidth="2.4"/>
        </g></g>
      </g>
    </svg>
  )
}
