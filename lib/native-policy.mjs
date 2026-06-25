// Transport-independent validation: neither transcript-only route rates delivery.
export function parseContentFeedback(text, transcript, transport, now = Date.now()) {
  let parsed;
  try { parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')); }
  catch { throw new Error('The reviewer returned incomplete JSON. No rating was saved.'); }
  const fields = ['whatWorked', 'contentPriority', 'evidence', 'explanation', 'practiceNext', 'uncertainty'];
  if (!parsed || ![0, 1, 2, 3, null].includes(parsed.task) ||
      fields.some(k => typeof parsed[k] !== 'string' || !parsed[k].trim() || parsed[k].length > 12000) ||
      typeof parsed.concern !== 'boolean' || !transcript.includes(parsed.evidence)) {
    throw new Error('The feedback could not be linked to an exact passage. No rating was saved.');
  }
  return {task: parsed.task, ...Object.fromEntries(fields.map(k => [k, parsed[k]])), concern: parsed.concern,
    communication: 'not_assessed', source: 'AI-coach provisional', transport,
    evidenceMode: 'machine transcript; audio not heard by reviewer', at: now};
}

export function nativeJobOpen(job, userId, revision, now = Date.now()) {
  return !!job && job.user_id === userId && job.state_revision === revision &&
    job.created_at <= now && now - job.created_at <= 10 * 60 * 1000;
}
