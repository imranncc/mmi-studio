// A teaching request remains valid across ordinary progress saves. Privacy and
// independent-practice boundaries deliberately invalidate it, even if reversed.
export function coachPolicy(state) {
  return JSON.stringify({
    epoch: state.coachEpoch || 0,
    consent: !!state.aiConsent,
    hidden: [...(state.hiddenProfiles || [])].sort(),
    corrections: Object.fromEntries(Object.entries(state.corrections || {}).sort(([a], [b]) => a.localeCompare(b))),
  });
}

export function policyMatches(request, state, revision, originalRevision) {
  // Requests queued by an older release retain its conservative revision gate.
  return request.policy ? request.policy === coachPolicy(state) : revision === originalRevision;
}

export function automaticJobId(action, attemptId) {
  return `auto-${action}-${attemptId}`;
}

export function publicCoachJob(job) {
  let request = {};
  try { request = JSON.parse(job.request); } catch {}
  return {
    id: job.id, action: request.action, attempt: request.attempt || null,
    lessonId: request.lessonId || null, profileId: request.profileId || null,
    status: job.status, createdAt: job.created_at, updatedAt: job.updated_at,
    error: job.error || null, automatic: !!request.automatic,
    ...(request.action === 'chat' ? {message: request.message || ''} : {}),
  };
}
