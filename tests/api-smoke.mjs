if(process.env.MMI_DISPOSABLE_DEMO!=='1')throw Error('Use only an isolated demo emulator');
// Run only against the fresh LOCAL mock user. Never point this at the published site.
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:5173';
const owner=crypto.randomUUID();