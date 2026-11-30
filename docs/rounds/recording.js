export function audioMime(blob) {
  let mime=(blob.type||'').split(';')[0];
  if(mime==='video/mp4') mime='audio/mp4';
  const extensions={wav:'audio/wav',mp3:'audio/mpeg',m4a:'audio/mp4',mp4:'audio/mp4',webm:'audio/webm',ogg:'audio/ogg',flac:'audio/flac',aac:'audio/aac'};
  if(!mime || mime==='application/octet-stream') mime=extensions[blob.name?.split('.').pop().toLowerCase()];
  if(!Object.values(extensions).includes(mime) && !['audio/mp3','audio/x-wav','audio/x-m4a'].includes(mime)) throw new Error('Choose a supported audio recording (WAV, MP3, M4A, WebM, OGG, FLAC or AAC).');
  return mime;
}

// Permission prompts may remain unanswered indefinitely; don't freeze the app.
export function createAudioRecorder(stream,Recorder=MediaRecorder){
 try {
  const preferred=['audio/webm;codecs=opus','audio/mp4','audio/webm'].find(type=>Recorder.isTypeSupported(type));
  return new Recorder(stream,preferred?{mimeType:preferred}:undefined);
 } catch(error) {stream.getTracks().forEach(track=>track.stop());throw error;}
}
export function discardCapture(state){
 if(state.recorder){state.recorder.onstop=null;state.recorder.ondataavailable=null;if(state.recorder.state==='recording')state.recorder.stop();}
 state.stream?.getTracks().forEach(track=>track.stop());
 state.audio=null;state.mimeType='';state.recorder=null;state.stream=null;
}
export function requestMicrophone(getUserMedia,timeoutMs=15000){
 return new Promise((resolve,reject)=>{
  let expired=false;
  const timer=setTimeout(()=>{expired=true;reject(new Error('Microphone permission is still pending. Allow microphone access in Chrome, then try again, or upload a recording.'));},timeoutMs);
  Promise.resolve().then(()=>getUserMedia({audio:true})).then(stream=>{
   clearTimeout(timer);
   if(expired){stream.getTracks().forEach(track=>track.stop());return;}
   resolve(stream);
  },error=>{clearTimeout(timer);reject(new Error(`Microphone unavailable: ${error.message||error.name}. You can upload a recording instead.`));});
 });
}
