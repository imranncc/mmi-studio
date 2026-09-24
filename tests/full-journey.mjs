if(process.env.MMI_DISPOSABLE_DEMO!=='1')throw Error('Use only an isolated demo emulator');
// LOCAL EMULATOR ONLY. Synthetic files and accelerated local break timestamps.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const origin='http://127.0.0.1:5173',recorder=crypto.randomUUID();
const cookie='mmi_demo=1',headers={Cookie:cookie,Origin:origin,'X-MMI-Recorder':recorder};
const note='LOCAL QA ONLY: synthetic software fixture, not a learner response or score.';
const wav=Buffer.alloc(44+8000*23);
wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
wav.writeUInt32LE(8000,24);wav.writeUInt32LE(8000,28);wav.writeUInt16LE(1,32);
wav.writeUInt16LE(8,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);wav.fill(128,44);