// Per-browser opt-in. An open page and an active event stream are required.
// Keep titles and results off the system notification surface.
export function createTaskAlerts(browser, showTasks) {
  const key = 'personal-agent:alerts:v1'
  const Notice = browser.Notification
  let previous
  let current
  let announced=new Set()
  let failed = false
  function close() {
    if (current) current.close()
    current = undefined
    announced.clear()
  }
  function status() {
    if (!Notice || typeof Notice.requestPermission !== 'function' || !browser.isSecureContext) return 'unavailable'
    if (Notice.permission === 'denied') return 'denied'
    try {
      if (Notice.permission !== 'granted' || browser.localStorage.getItem(key) !== 'yes') return 'off'
      return failed ? 'failed' : 'on'
    } catch { return 'unavailable' }
  }
  async function toggle() {
    const state = status()
    if (state === 'unavailable' || state === 'denied') return state
    try {
      if (state === 'on' || state === 'failed') {
        browser.localStorage.removeItem(key)
        close()
      } else if (Notice.permission === 'granted' || await Notice.requestPermission() === 'granted') {
        browser.localStorage.setItem(key, 'yes')
      }
      failed = false
      return status()
    } catch { return 'unavailable' }
  }
  function sync(tasks) {
    const ids = new Set(tasks.filter(task=>task.unread).map(task=>task.id))
    const added = previous ? [...ids].filter(id=>!previous.has(id)) : []
    previous = ids
    if (!ids.size || status() !== 'on') return close()
    for(const id of announced)if(!ids.has(id))announced.delete(id)
    if(!announced.size)close()
    if (!added.length || browser.document.visibilityState !== 'hidden') return
    try {
      const batch=[...announced,...added]
      close()
      announced=new Set(batch)
      current = new Notice('个人助手', {
        tag:'personal-agent-tasks', body:'后台任务有新进展，点击查看。', silent:true,
      })
      current.onclick = () => {
        close()
        browser.focus()
        showTasks()
      }
    } catch { failed = true }
  }
  return { sync, status, toggle, close }
}
