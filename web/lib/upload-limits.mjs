// Long video recordings can exceed the old 25 MiB cap.
export const maxRecordingBytes=64*1024*1024;
export const maxMultipartBytes=maxRecordingBytes+1024*1024;
export class UploadLimitError extends Error {}
export async function boundedMultipartForm(request,limit=maxMultipartBytes) {
 const declared=request.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>limit))throw new UploadLimitError('The upload exceeds the recording limit. Keep your local copy and use a smaller recording.');
 if(!request.body)throw new Error('The recording upload has no body.');
 let total=0;
 const body=request.body.pipeThrough(new TransformStream({transform(chunk,controller){total+=chunk.byteLength;if(total>limit)throw new UploadLimitError('The upload exceeds the recording limit. Keep your local copy and use a smaller recording.');controller.enqueue(chunk);}}));
 // Enforce the stream limit even without Content-Length, before multipart
 // materialization. This avoids an unbounded arrayBuffer copy of the request.
 return new Response(body,{headers:request.headers}).formData();
}
