export function providerError(status) {
  if (status===400 || status===401 || status===403) return 'Gemini rejected the key. Check the key, API restrictions and allowed website origins in Google AI Studio.';
  if (status===404) return 'Selected Gemini model is unavailable. Check connection and choose an accessible audio-capable model.';
  if (status===429) return 'Gemini quota or rate limit reached. Check billing/quota or try later.';
  return `Gemini returned HTTP ${status}. Try again later; your recording is still available.`;
}

export async function listModels(key, fetcher=fetch) {
  if (!key.trim()) throw new Error('Enter your Gemini API key first.');
  const models=[];
  let token='';
  do {
    const url=new URL('https://generativelanguage.googleapis.com/v1beta/models');
    url.searchParams.set('pageSize','100');
    if(token) url.searchParams.set('pageToken',token);
    const response=await fetcher(url.href,{headers:{'x-goog-api-key':key.trim()},signal:AbortSignal.timeout(20000)});
    if(!response.ok) throw new Error(providerError(response.status));
    const body=await response.json();
    models.push(...(body.models||[]).filter(m=>m.supportedGenerationMethods?.includes('generateContent')).map(m=>m.name.replace(/^models\//,'')));
    token=body.nextPageToken||'';
  } while(token);
  if(!models.length) throw new Error('This key has no accessible generateContent models. Check Gemini API access.');
  return [...new Set(models)].sort();
}

// Settings and credentials deliberately live only in the current document.
export function setupProvider({keyId,modelId,statusId,checkId,clearId,showId}) {
  const el=id=>document.getElementById(id);
  const key=el(keyId), model=el(modelId), status=el(statusId);
  let generation=0;
  const invalidate=()=>{generation++;status.textContent=key.value.trim() ? 'Key entered · connection not checked' : 'Gemini · key not set';};
  key.addEventListener('input',invalidate);
  model.addEventListener('input',invalidate);
  el(clearId).onclick=()=>{key.value='';key.type='password';el(showId).textContent='Show key';invalidate();};
  el(showId).onclick=()=>{key.type=key.type==='password'?'text':'password';el(showId).textContent=key.type==='password'?'Show key':'Hide key';};
  el(checkId).onclick=async()=>{
    const current=++generation;
    el(checkId).disabled=true; status.textContent='Checking Gemini access…';
    try {
      const models=await listModels(key.value);
      if(current!==generation) return;
      const list=el(model.getAttribute('list')); list.replaceChildren();
      for(const name of models) {const option=document.createElement('option');option.value=name;list.append(option);}
      if(!models.includes(model.value.trim())) model.value=models.find(name=>/gemini.*flash/.test(name) && !/image|tts|live|native-audio/.test(name))||models[0];
      status.textContent=`Connected to Gemini · ${models.length} models available. Audio support and generation quota are checked when generating.`;
    } catch(error) {if(current===generation) status.textContent=error.name==='TimeoutError'?'Connection check timed out. Try again.':error instanceof TypeError?'Could not connect to Google. Check your network and browser restrictions.':error.message;}
    finally {el(checkId).disabled=false;}
  };
  return ()=>{
    const value=model.value.trim().replace(/^models\//,'');
    if(!/^[a-zA-Z0-9._-]+$/.test(value)) throw new Error('Enter a valid Gemini model ID.');
    if(!key.value.trim()) throw new Error('Enter your Gemini API key on this page first.');
    return {key:key.value.trim(),model:value};
  };
}
