import test from 'node:test';
import assert from 'node:assert/strict';
import {boundedMultipartForm,UploadLimitError,maxRecordingBytes,maxMultipartBytes} from '../lib/upload-limits.mjs';
test('recording upload cap accommodates compressed video plus bounded multipart overhead',()=>{assert.equal(maxRecordingBytes,64*1024*1024);assert.equal(maxMultipartBytes,65*1024*1024);});
test('declared oversized multipart is rejected without consuming the body',async()=>{
 let consumed=false;const req={headers:new Headers({'content-length':String(maxMultipartBytes+1)}),get body(){consumed=true;return null;}};
 await assert.rejects(boundedMultipartForm(req),UploadLimitError);assert.equal(consumed,false);
});
test('stream cap rejects oversized chunked requests even without Content-Length',async()=>{
 const headers=new Headers({'content-type':'multipart/form-data; boundary=qa-boundary'});
 const body=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('--qa-boundary\r\nContent-Disposition: form-data; name="audio"; filename="qa.webm"\r\nContent-Type: video/webm\r\n\r\n'));c.enqueue(new Uint8Array(2048));c.enqueue(new TextEncoder().encode('\r\n--qa-boundary--\r\n'));c.close();}});
 await assert.rejects(boundedMultipartForm({headers,body},1024),/upload exceeds/);
});
test('bounded multipart preserves supported recording metadata and bytes',async()=>{
 const form=new FormData();form.append('recordingId','test-recording');form.append('audio',new Blob([new Uint8Array(2048)],{type:'video/webm'}),'answer.webm');
 const request=new Request('http://localhost/upload',{method:'POST',body:form});const parsed=await boundedMultipartForm(request,4096);
 assert.equal(parsed.get('recordingId'),'test-recording');assert.equal(parsed.get('audio').size,2048);assert.equal(parsed.get('audio').type,'video/webm');
});
