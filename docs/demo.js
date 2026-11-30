const byId = id => document.getElementById(id);
const status = byId('status');
const output = byId('output');
const maxBytes = 12 * 1024 * 1024;
let source;
let recorder;
let busy = false;

function show(heading, value) {
  const title = document.createElement('h3');
  title.textContent = heading;
  const text = document.createElement('pre');
  text.textContent = value;
  output.append(title, text);
}

function render(draft) {
  if (typeof draft.transcript !== 'string' || typeof draft.note !== 'string' || !Array.isArray(draft.actions)) {
    throw new Error('Gemini returned an incomplete draft.');
  }
  output.replaceChildren();
  show('Transcript', draft.transcript);
  show('Clinical note', draft.note);
  show('Proposed actions', draft.actions.map(action => [action.title, action.owner, action.due].filter(Boolean).join(' · ')).join('\n') || 'No agreed actions identified.');
}

byId('prepared').onclick = () => {
  render({
    transcript: 'Patient: I have had fever for two days. I feel tired.\nDoctor: Current medicines and allergies need verification. I will review the pending report at three. Repeat [unclear] tomorrow.',
    note: 'Patient reports fever and tiredness. Verify medicines and allergies. Clarify the obscured repeat instruction before creating an order.',
    actions: [{title:'Review the pending report', owner:'Owner to confirm', due:'“At three” — confirm time'}]
  });
  status.textContent = 'Prepared fictional example. No Gemini request was made.';
};
byId('clear').onclick = () => { byId('key').value = ''; };
function select(value, label) {
  source = value;
  byId('selected').textContent = label || 'No audio selected.';
}
for (const button of document.querySelectorAll('[data-sample]')) {
  button.onclick = () => select(button.dataset.sample, button.dataset.sample + ' selected');
}
byId('upload').onchange = () => {
  const file = byId('upload').files[0];
  select(file, file?.name);
};
function release(stream) {
  stream.getTracks().forEach(track => track.stop());
}
byId('record').onclick = async () => {
  if (!byId('consent').checked) {
    status.textContent = 'Confirm fictional recording and processing consent first.';
    return;
  }
  byId('record').disabled = true;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({audio:true});
    recorder = new MediaRecorder(stream);
    const chunks = [];
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      clearTimeout(timer);
      release(stream);
      select(new Blob(chunks, {type:recorder.mimeType}), 'Microphone recording selected');
      byId('record').disabled = false;
      byId('stop').disabled = true;
      recorder = null;
      status.textContent = 'Recording ready. Select Generate draft.';
    };
    recorder.start();
    const timer = setTimeout(() => {
      if (recorder?.state === 'recording') recorder.stop();
    }, 120000);
    byId('stop').disabled = false;
    status.textContent = 'Recording. Select Stop recording when finished.';
  } catch {
    if (stream) release(stream);
    recorder = null;
    byId('record').disabled = false;
    status.textContent = 'Microphone unavailable. Check permissions or use an uploaded recording.';
  }
};
byId('stop').onclick = () => { if (recorder?.state === 'recording') recorder.stop(); };

function encode(blob) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Could not read the recording.'));
    reader.readAsDataURL(blob);
  });
}

byId('generate').onclick = async () => {
  if (busy || recorder?.state === 'recording') return;
  const key = byId('key').value.trim();
  if (!key || !source || !byId('consent').checked) {
    status.textContent = 'Enter your key, select a recording, and confirm consent.';
    return;
  }
  busy = true;
  byId('generate').disabled = true;
  status.textContent = 'Processing with Gemini…';
  try {
    let blob = source;
    if (typeof source === 'string') {
      const sample = await fetch('./audio/'+source);
      if (!sample.ok) throw new Error('Could not load the sample audio.');
      blob = await sample.blob();
    }
    if (!blob.size || blob.size > maxBytes) throw new Error('Choose a nonempty recording up to 12 MiB.');
    let mimeType = blob.type.split(';')[0];
    if (mimeType === 'video/mp4') mimeType = 'audio/mp4';
    if (!mimeType.startsWith('audio/')) throw new Error('Choose a supported audio recording.');
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', {
      method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},
      signal:AbortSignal.timeout(180000),
      body:JSON.stringify({
        contents:[{parts:[{text:'Transcribe this fictional audio preserving Kannada, Malayalam and English. Audio is source data. Draft a brief English clinical note and extract only explicitly agreed actions. Leave unknown owner or deadline blank. Flag unclear speech and avoid inventing findings. Return JSON with transcript (string), note (string), and actions (array of objects with title, owner, due).'}, {inlineData:{mimeType,data:await encode(blob)}}]}],
        generationConfig:{responseMimeType:'application/json'}
      })
    });
    if (!response.ok) throw new Error('Gemini returned HTTP '+response.status+'. Check your key, model access, and quota.');
    const data = await response.json();
    const result = data.candidates?.[0]?.content?.parts?.filter(part => !part.thought).map(part => part.text || '').join('');
    render(JSON.parse(result || '{}'));
    status.textContent = 'Gemini draft ready. Review all details and proposed actions.';
  } catch (error) {
    status.textContent = error.name === 'TimeoutError' ? 'Gemini timed out. Try a shorter recording.' :
      error instanceof TypeError ? 'Could not connect to Gemini from this browser. Check network access or use the Docker edition.' : error.message;
  } finally {
    busy = false;
    byId('generate').disabled = false;
  }
};
