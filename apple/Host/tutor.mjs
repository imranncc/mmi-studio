// The caller supplies a transport. The demo never launches a provider or loads a profile.
export function answer({events, start, threadId, timeout = 2000, interrupt = () => {}}) {
  return new Promise((resolve, reject) => {
    const items = new Map(), early = []
    let turn, done = false, size = 0
    const timer = setTimeout(() => {
      finish(new Error('Tutor deadline exceeded'))
      if (turn) Promise.resolve().then(() => interrupt(turn)).catch(() => {})
    }, timeout)
    function finish(error, text) {
      if (done) return
      done = true
      clearTimeout(timer)
      events.off('notification', receive)
      events.off('closed', closed)
      early.length = 0
      if (error) reject(error)
      else resolve(text)
    }
    const closed = () => finish(new Error('Tutor connection closed'))
    function receive(event) {
      const p = event?.params
      if (done || !p || p.threadId !== threadId) return
      const complete = event.method === 'turn/completed'
      if (!complete && event.method !== 'item/completed') return
      const id = complete ? p.turn?.id : p.turnId
      if (!id || (turn && id !== turn)) return
      if (!turn) {
        size += JSON.stringify(event).length
        if (early.length >= 64 || size > 200000) return finish(new Error('Early event limit exceeded'))
        early.push(event)
        return
      }
      if (!complete) {
        const item = p.item
        if (item?.type === 'agentMessage' && item.id && typeof item.text === 'string') {
          if (items.size >= 128 || item.text.length > 100000) return finish(new Error('Answer limit exceeded'))
          items.set(item.id, item)
        }
        return
      }
      if (p.turn.status !== 'completed') return finish(new Error('Interrupted turn'))
      const all = [...items.values()]
      const final = all.filter(x => x.phase === 'final_answer')
      const text = (final.length ? final : all.filter(x => !x.phase)).map(x => x.text).join('\n').trim()
      if (!text) return finish(new Error('Empty reply'))
      finish(null, text)
    }
    events.on('notification', receive)
    events.once('closed', closed)
    Promise.resolve().then(start).then(response => {
      if (done) return
      turn = response?.turn?.id
      if (!turn) return finish(new Error('Missing turn ID'))
      for (const event of early.splice(0)) receive(event)
    }).catch(() => finish(new Error('Unable to start turn')))
  })
}
