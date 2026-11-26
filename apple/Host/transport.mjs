// The disposable worker and its fixture share a random value for one process only.
export function localTransport({port, session, timeout = 5000}) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid local port')
  if (!/^[a-f0-9]{64}$/.test(session)) throw Error('Missing fixture session')
  const endpoint = new URL('http://127.0.0.1:'+port+'/api/tutor-host')
  return async function request(message) {
    const url = new URL(endpoint)
    const audio = message.action === 'audio'
    const headers = {'X-MMI-Host':session}
    if (audio) {
      if (!message.job || !message.lease) throw Error('Missing audio lease')
      url.searchParams.set('job', message.job)
      headers['X-MMI-Lease'] = message.lease
    } else {
      headers['Content-Type'] = 'application/json'
    }
    try {
      const response = await fetch(url, {
        headers, redirect:'error', method:audio?'GET':'POST',
        signal:AbortSignal.timeout(timeout),
        body:audio?undefined:JSON.stringify(message)
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw Object.assign(Error('Studio rejected the request'),{status:response.status})
      }
      if (audio) return response
      return await response.json()
    } catch (error) {
      if (Number.isInteger(error.status)) throw error
      throw Error('Local studio unavailable')
    }
  }
}
