if(process.env.MMI_DISPOSABLE_DEMO!=='1')throw Error('Use only an isolated demo emulator');
// Retired direct-native transport; current fault coverage is in bridge-faults.mjs.
import assert from 'node:assert/strict';
const r=await fetch('http://127.0.0.1:5173/api/native-coach',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phase:'prepare'})});assert.equal(r.status,410);console.log('PASS: retired native transport is unavailable.');
