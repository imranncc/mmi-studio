import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,stat,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {saveRecordingDownload,maxTranscriptionRecordingBytes} from './recording-download.mjs';

async function fixture(run){const directory=await mkdtemp(join(tmpdir(),'mmi-download-qa-'));try{await run(join(directory,'recording'));}finally{await rm(directory,{recursive:true,force:true});}}
function stream(size,chunkSize=1024*1024){let left=size;return new ReadableStream({pull(controller){if(!left){controller.close();return;}const amount=Math.min(left,chunkSize);controller.enqueue(new Uint8Array(amount).fill(7));left-=amount;}});}
test('an oversized declared download is rejected without creating a local recording',async()=>{
 await fixture(async file=>{await assert.rejects(saveRecordingDownload(new Response(stream(1),{headers:{'content-length':String(maxTranscriptionRecordingBytes+1)}}),file),/64 MiB/);await assert.rejects(stat(file),{code:'ENOENT'});});
});
