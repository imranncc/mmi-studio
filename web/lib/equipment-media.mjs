/**
 * getUserMedia has no AbortSignal support. Bound the UI wait and release any
 * stream that arrives after cancellation, timeout, navigation or a new check.
 * @param {{getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>, constraints: MediaStreamConstraints, signal: AbortSignal, timeoutMs?: number}} options
 * @returns {Promise<MediaStream>}
 */
export function requestEquipmentMedia({getUserMedia, constraints, signal, timeoutMs = 25000}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;
    const fail = (name, message) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      reject(Object.assign(new Error(message), {name}));
    };
    const abort = () => fail('AbortError', 'Device check cancelled.');
    if (signal.aborted) { abort(); return; }
    signal.addEventListener('abort', abort, {once: true});
    timer = setTimeout(() => fail('TimeoutError', 'Device permission did not finish.'), timeoutMs);
    Promise.resolve().then(() => getUserMedia(constraints)).then(stream => {
      if (settled || signal.aborted) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      resolve(stream);
    }, error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      reject(error);
    });
  });
}
