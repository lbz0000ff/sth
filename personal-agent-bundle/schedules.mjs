// DSH schedules are host-wide. Only expose tasks created through this
// adapter, still addressed to the pinned session. Never accept a target.
const timingFields = {
  after_seconds: { type:'integer', description:'Once, this many seconds from now.' },
  at: { type:'string', description:'Once, future ISO 8601 datetime with explicit UTC offset or Z.' },
  daily: { type:'string', description:'Repeat daily at HH:mm, only for an explicit recurring request.' },
  time_zone: { type:'string', description:'IANA zone for daily, e.g. Asia/Shanghai.' },
}
const fields = {
  title: { type:'string', description:'Short name, at most 120 characters.' },
  prompt: { type:'string', description:'Instruction to execute when due. For a reminder, say what to remind the user of.' },
}
const id = { type:'string', required:true, description:'ID from schedule_list or schedule_create.' }
export const scheduleTools = [
  ['schedule_create','Only on explicit user request. Schedule a reminder or future work in this chat. Supply exactly one of after_seconds, at, daily. Returns next time in UTC.', {
    title:{...fields.title,required:true}, prompt:{...fields.prompt,required:true}, ...timingFields,
  }],
  ['schedule_list','List personal reminders and scheduled tasks in this chat.', {}],
  ['schedule_view','Inspect one personal schedule.', {id}],
  ['schedule_edit','Only on explicit request. Cancel with delete, pause, resume or update one personal schedule. Use updatedAt from the latest list or view.', {
    id, action:{type:'string',required:true,enum:['update','pause','resume','delete']},
    expectedUpdatedAt:{type:'string',required:true,description:'Exact updatedAt value from the task.'}, ...fields, ...timingFields,
  }],
]

function timing(args) {
  const {after_seconds, at, daily, time_zone} = args
  if ([after_seconds,at,daily].filter(v=>v!==undefined).length!==1 || (time_zone!==undefined && !daily)) {
    throw Error('Supply one of after_seconds, at or daily with time_zone')
  }
  if (after_seconds!==undefined) {
    if (!Number.isSafeInteger(after_seconds) || after_seconds<=0) throw Error('Positive integer seconds required')
    return {kind:'after',after_seconds}
  }
  if (at!==undefined) {
    if (!/(Z|[+-]\d\d:\d\d)$/.test(at) || !(Date.parse(at)>Date.now())) throw Error('Future ISO datetime with timezone required')
    return {kind:'at',at}
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(daily) || !time_zone) throw Error('Daily needs HH:mm and a time zone')
  return {kind:'daily',daily:{time:daily+':00',time_zone}}
}

function describe(row) {
  const {id,title,prompt,status,kind,scheduledAt,updatedAt,time,timeZone} = row
  return {id,title,prompt,status,kind,scheduledAt,updatedAt,time,timeZone,lastDeliveredAt:row.lastDelivery?.deliveredAt}
}

export async function manageSchedule({api,sessionId,owned,save,signal}, name, args) {
  const belongs = row => owned.includes(row.id) && row.target?.kind==='session' && row.target.sessionId===sessionId
  if (name==='schedule_list') return (await api.catalog()).filter(belongs).map(describe)
  if (name==='schedule_create') {
    const row=await api.create({title:args.title,prompt:args.prompt,timing:timing(args),
      target:{kind:'session',sessionId}},sessionId,signal)
    try { await save([...owned,row.id]) }
    catch (error) {
      await api.edit({id:row.id,action:'delete',expectedUpdatedAt:row.updatedAt},sessionId)
      throw error
    }
    return describe(row)
  }
  if (!owned.includes(args.id)) throw Error('Personal schedule not found')
  const row=await api.view({id:args.id})
  if (!belongs(row)) throw Error('Personal schedule not found')
  if (name==='schedule_view') return describe(row)
  if (name!=='schedule_edit' || !row.updatedAt || args.expectedUpdatedAt!==row.updatedAt) {
    throw Error('Schedule changed. Refresh with schedule_view first.')
  }
  const request={id:row.id,expectedUpdatedAt:row.updatedAt,action:'update'}
  const {action,title,prompt}=args
  const hasTiming=Object.keys(timingFields).some(key=>args[key]!==undefined)
  if (action==='update') {
    const patch={}
    if (title!==undefined) patch.title=title
    if (prompt!==undefined) patch.prompt=prompt
    if (hasTiming) patch.timing=timing(args)
    if (!Object.keys(patch).length) throw Error('No changes provided')
    request.patch=patch
  } else {
    if (title!==undefined || prompt!==undefined || hasTiming) throw Error('Only update accepts changes')
    if (action==='delete') request.action='delete'
    else if (action==='pause' || action==='resume') request.patch={active:action==='resume'}
    else throw Error('Invalid schedule action')
  }
  const result=await api.edit(request,sessionId,signal)
  if (result.code) throw Error(result.code)
  if (result.deleted) {
    await save(owned.filter(key=>key!==row.id))
    return {id:row.id,deleted:true}
  }
  return describe(result)
}
