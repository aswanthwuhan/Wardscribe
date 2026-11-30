// Permission prompts may remain unanswered indefinitely; don't freeze the app.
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
