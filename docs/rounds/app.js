'use strict';
import {auditFetch as fetch} from './audit-api.js?v=20261130-patient-first';
import {requestMicrophone,discardCapture,createAudioRecorder,audioMime} from './recording.js?v=20261130-patient-first';
const $ = id => document.getElementById(id);
const state = { patients: [], encounter: null, candidate: null, confirmedPatient: null, mode: 'record', audio: null, mimeType: '', recorder: null, stream: null, busy: false, previewURL: null, dirty: false };
const noteLabels = { history: 'Patient account / history', examination: 'Examination findings', medicines: 'Current medicines', allergies: 'Allergies', suspectedADR: 'Suspected adverse drug reactions', assessment: 'Clinician assessment', prescriptions: 'New prescriptions', plan: 'Plan' };
function el(tag, attrs = {}, text) { const node = document.createElement(tag); for (const [key, value] of Object.entries(attrs)) { if (key === 'class') node.className = value; else node.setAttribute(key, value); } if (text !== undefined) node.textContent = text; return node; }
function message(text, error = false) { $('message').textContent = text; $('message').className = error ? 'error' : ''; $('message').hidden = false; }
async function api(path, options = {}) { const response = await fetch(path, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } }); const body = await response.json(); if (!response.ok) throw new Error(body.error || body.message || `Request failed (${response.status})`); return body; }
function setBusy(busy) { state.busy = busy; for (const id of ['process-audio', 'run-demo', 'save-draft', 'review-note', 'start-recording']) { const button = $(id); if (button) button.disabled = busy; }; }
async function run(action) { if (state.busy) return; setBusy(true); try { await action(); } catch (error) { message(error.message, true); } finally { setBusy(false); } }
function renderPatients(patients, searched = false) { const root = $('patient-results'); root.replaceChildren(); if (searched && patients.length > 1) root.append(el('p', { class: 'fineprint' }, 'More than one patient matches. Check bed and patient ID before selecting.')); if (!patients.length) root.append(el('p', { class: 'fineprint' }, 'No patient found. Try a bed number or set up a fictional patient below.')); for (const patient of patients) { const button = el('button', { class: 'patient-option', type: 'button' }); button.append(el('span', { class: 'patient-initial' }, patient.name.split(' ').map(p => p[0]).slice(0, 2).join(''))); const info = el('span'); info.append(el('strong', {}, patient.name), el('small', {}, `${patient.id} · ${patient.age} years · ${patient.gender || 'Gender not recorded'}`)); button.append(info, el('span', { class: 'bed' }, `Bed ${patient.bed}`)); button.addEventListener('click', () => selectCandidate(patient)); root.append(button); } }
const sessionAudio = new Map();
function selectCandidate(patient) { state.candidate = patient; const root = $('patient-confirmation'); root.hidden = false; root.replaceChildren(); const box = el('div', { class: 'confirmation-box' }); box.append(el('strong', {}, `Confirm patient ID: ${patient.id}`), el('p', {}, `${patient.name} · Bed ${patient.bed} · ${patient.gender || 'Gender not recorded'}. Match this ID to the fictional chart before linking.`)); const button = el('button', { class: 'button primary' }, 'Confirm this patient ID'); button.addEventListener('click', () => run(async () => { if (state.encounter?.patientId && state.encounter.patientId !== patient.id) throw new Error('Use Next patient to start a new encounter, or open a previous encounter below.'); if (state.confirmedPatient && state.confirmedPatient.id !== patient.id) resetCapture(); if (state.encounter) { state.encounter = await api(`/api/encounters/${state.encounter.id}`, { method: 'PATCH', body: JSON.stringify({ revision: state.encounter.revision, patientId: patient.id, transcript: state.encounter.transcript, note: state.encounter.note, tasks: state.encounter.tasks, uncertainties: state.encounter.uncertainties }) }); renderEncounter(); } state.confirmedPatient = patient; renderPatientConfirmation(); message(`Patient ID ${patient.id} confirmed${state.encounter ? ' and linked to this draft' : '. The next draft will use this confirmed patient'}.`); })); box.append(button); root.append(box); loadPatientHistory(patient, box).catch(error => message(error.message, true)); }
async function loadPatientHistory(patient, parent) {
  const encounters = await api('/api/encounters');
  if (!parent.isConnected) return;
  const history = el('section', {class:'team-action'});
  history.append(el('h3', {}, 'Previous encounters'));
  const previous = encounters.filter(entry => entry.patientId === patient.id);
  if (!previous.length) history.append(el('p', {}, 'No saved encounters for this patient.'));
  for (const entry of previous) {
    const label = new Date(entry.createdAt).toLocaleString() + ' · ' + (entry.reviewed ? 'Reviewed' : 'Draft');
    const open = el('button', {class:'button secondary',type:'button'}, 'Open transcript · ' + label);
    open.onclick = () => run(async () => {
      if (state.dirty) throw new Error('Save your current edits before opening another encounter.');
      resetCapture();
      state.encounter = entry;
      state.confirmedPatient = patient;
      renderPatientConfirmation();
      renderEncounter();
      $('encounter-workspace').scrollIntoView();
    });
    history.append(el('div'));
    history.lastElementChild.append(open);
  }
  parent.append(history);
}

function syncCaptureGate() { $('capture-inputs').disabled=!state.confirmedPatient; $('capture-gate').textContent=state.confirmedPatient ? `Capture for ${state.confirmedPatient.name} · ${state.confirmedPatient.id}. Choose recording or upload below.` : 'Choose or create a patient, then confirm their ID to record or upload audio.'; }
function renderPatientConfirmation() { syncCaptureGate(); if (!state.confirmedPatient) return; const root = $('patient-confirmation'); root.hidden = false; root.replaceChildren(el('div', { class: 'confirmation-box' }, `✓ Confirmed ${state.confirmedPatient.id} · ${state.confirmedPatient.name} · Bed ${state.confirmedPatient.bed}`)); }
async function searchPatients() { const query = $('patient-search').value.trim(); const matches = query ? await api(`/api/match?q=${encodeURIComponent(query)}`) : state.patients; renderPatients(matches, true); }
function sourceLinks(ids) { const root = el('span', { class: 'task-source' }); for (const id of ids || []) { const anchor = el('a', { href: `#source-${id}` }, `Source ${id}`); anchor.addEventListener('click', () => { $('source-transcript-panel').open = true; document.querySelectorAll('.highlight').forEach(n => n.classList.remove('highlight')); $(`source-${id}`)?.classList.add('highlight'); }); root.append(anchor); } return root; }
function updateDirty() { state.dirty = true; $('encounter-state').textContent = 'Unsaved changes · Save changes, then confirm the reviewed note. Other team sessions show the last saved version.'; }
async function copyNote(text) {
  text = text.replace(/[ \t]*\[\s*L\d+(?:\s*[-–]\s*L?\d+)?(?:\s*[,;]\s*L\d+(?:\s*[-–]\s*L?\d+)?)*(?:\s*;[^\]\r\n]*)?\s*\]/gi, '');
  if (!text.trim()) throw new Error('This note field is empty.');
  try { await navigator.clipboard.writeText(text); }
  catch { throw new Error('Clipboard access is unavailable. Select the note text and copy it manually.'); }
  message('Note copied to clipboard.');
}

function duePicker(value, onChange) {
  const fields = el('div', {class:'due-picker'});
  const date = el('input', {type:'date','aria-label':'Due date'});
  const time = el('input', {type:'time','aria-label':'Due time'});
  const previous = el('small', {}, value ? 'Saved: '+value : 'No deadline');
  const match = (value || '').match(/^(?:(\d{4}-\d{2}-\d{2})(?:[ T]|$))?(?:(\d{2}:\d{2}))?$/);
  if (match) {
    date.value = match[1] || '';
    time.value = match[2] || '';
  }
  const update = () => onChange([date.value,time.value].filter(Boolean).join(' '));
  date.onchange = update;
  time.onchange = update;
  const clear = el('button', {type:'button',class:'button secondary'}, 'Clear');
  clear.onclick = () => { date.value = ''; time.value = ''; update(); };
  fields.append(date,time,clear,previous);
  return fields;
}

function isUrgent(task) {
  return task.urgent ?? /^\s*(?:\[urgent\]|urgent\b)/i.test(task.title);
}

function urgentBadge() {
  return el('span', {class:'urgent-badge'}, 'Urgent');
}

function renderEncounter() { state.cancelVoiceUpdate?.(); if (state.historyAudioURL) { URL.revokeObjectURL(state.historyAudioURL); state.historyAudioURL = null; } const encounter = state.encounter; if (!encounter) { $('encounter-workspace').hidden = true; return; } state.dirty = false; $('encounter-workspace').hidden = false; const patient = state.patients.find(p => p.id === encounter.patientId); $('encounter-state').textContent = `${encounter.mode === 'demo' ? 'PREPARED FICTIONAL DEMO · ' : ''}${patient ? `${patient.name} · ${patient.id} · Bed ${patient.bed}` : 'Unlinked draft · confirm a patient ID before review'} · Revision ${encounter.revision} · ${encounter.reviewed ? 'Reviewed and shared' : 'Awaiting clinician review'}`; const transcript = $('transcript'); transcript.replaceChildren(); if (encounter.mode === 'saved-audio' && /^demo-[12]$/.test(encounter.id)) transcript.append(el('audio',{controls:'',preload:'none',src:'../audio/'+encounter.id+'.mp4','aria-label':'Saved demo recording'})); const retained = sessionAudio.get(encounter.id); if (retained) { const audio = el('audio', {controls:'', 'aria-label':'Encounter recording'}); const url = URL.createObjectURL(retained); audio.src = url; state.historyAudioURL = url; transcript.append(audio); } else if (encounter.mode === 'audio') transcript.append(el('p', {class:'fineprint'}, 'Saved transcript available. Original audio is unavailable in this browser session.')); for (const line of encounter.transcript) { const node = el('div', { id: `source-${line.id}`, class: `transcript-line${line.unclear ? ' unclear' : ''}` }); const heading = el('div', { class: 'speaker' }); heading.append(el('span', {}, line.speaker || 'Unidentified speaker'), el('span', {}, `${line.id}${line.unclear ? ' · UNCLEAR' : ''}`)); const editor = el('textarea', {rows:'2', maxlength:'6000', 'aria-label':'Transcript line '+line.id}); editor.value = line.text; editor.addEventListener('input', () => { line.text = editor.value; updateDirty(); }); node.append(heading, editor); transcript.append(node); }
  const notes = $('clinical-note');
  notes.replaceChildren();
  const copyAll = el('button', {type:'button',class:'button secondary'}, 'Copy all notes');
  copyAll.onclick = () => run(() => copyNote(Object.entries(noteLabels)
    .map(([key,label]) => label+'\n'+(encounter.note[key] || '')).join('\n\n')));
  notes.append(copyAll);
  for (const [key, label] of Object.entries(noteLabels)) {
    const row = el('div', {class:'note-copy-row'});
    const field = el('label', {class:'note-field'});
    const input = el('textarea', {rows:'2', 'aria-label':label});
    input.value = encounter.note[key] || '';
    input.addEventListener('input', () => { encounter.note[key] = input.value; updateDirty(); });
    const copy = el('button', {type:'button',class:'button secondary','aria-label':'Copy '+label}, 'Copy');
    copy.onclick = () => run(() => copyNote(input.value));
    field.append(el('span', {}, label), input);
    row.append(field, copy);
    notes.append(row);
  }
  const tasks = $('tasks'); tasks.replaceChildren();
  state.confirmAllEvents?.abort();
  state.confirmAllEvents = new AbortController();
  const confirmable = encounter.tasks.filter(task => !task.deleted && task.title.trim());
  if (confirmable.length) {
    const confirmAll = el('button', {type:'button',class:'button secondary'}, 'Confirm all actions');
    const syncButton = () => { confirmAll.disabled = encounter.tasks.every(task => task.deleted || !task.title.trim() || task.confirmed); };
    confirmAll.onclick = () => {
      for (const checkbox of tasks.querySelectorAll('[data-confirm]')) {
        if (checkbox.closest('.task-row')?.querySelector('.task-title input')?.value.trim() && !checkbox.checked) {
          checkbox.checked = true;
          checkbox.dispatchEvent(new Event('change', {bubbles:true}));
        }
      }
      message('Actions confirmed. Save changes to update the Team board.');
    };
    for (const event of ['change','input']) tasks.addEventListener(event, syncButton, {signal:state.confirmAllEvents.signal});
    syncButton();
    tasks.append(confirmAll);
  }
 $('task-count').textContent = `${encounter.tasks.length} proposed actions`; if (!encounter.tasks.length) tasks.append(el('p', { class: 'fineprint' }, 'No agreed actions extracted. Do not infer an action from missing details.')); for (const task of encounter.tasks.filter(task => !task.deleted)) { const row = el('div', { class: 'task-row' }); for (const [key, label] of [['title', 'Action'], ['owner', 'Delegated to'], ['due', 'Due · confirm date and time']]) { const field = el('label', { class: key === 'title' ? 'task-title' : '' }); if (key === 'due') {
    field.append(el('span', {}, 'Deadline'), duePicker(task.due, due => {
      task.due = due;
      task.confirmed = false;
      const checkbox = row.querySelector('[data-confirm]');
      if (checkbox) { checkbox.checked = false; checkbox.dispatchEvent(new Event('change',{bubbles:true})); }
      updateDirty();
    }));
    row.append(field);
    continue;
  } const delegation = key === 'owner' ? delegationPicker(task.owner) : null; const input = delegation ? delegation.picker : el('input', { type: 'text', 'aria-label': `${label}: ${task.title}`, placeholder: key === 'owner' ? 'Not stated' : key === 'due' ? 'Not stated' : '' }); input.value = task[key] || ''; input.addEventListener('input', () => { if (delegation?.addOption.selected) return; task[key] = input.value; task.confirmed = false; const checkbox = row.querySelector('[data-confirm]'); if (checkbox) checkbox.checked = false; updateDirty(); }); field.append(el('span', {}, label), input); if (key === 'title') field.append(sourceLinks(task.sourceIds)); row.append(field); if (delegation) row.append(delegation.form); } const checks = el('div', { class: 'task-confirm' }); for (const [key, label] of [['confirmed', 'Confirm action'], ['done', 'Completed'], ['urgent', 'Urgent']]) { const field = el('label', key === 'confirmed' ? {class:'action-tick'} : {}); const checkbox = el('input', { type: 'checkbox', ...(key === 'confirmed' ? { 'data-confirm': 'true' } : {}) }); checkbox.checked = key === 'urgent' ? isUrgent(task) : Boolean(task[key]); checkbox.addEventListener('change', () => { task[key] = checkbox.checked; if (key === 'urgent') row.classList.toggle('urgent-action',checkbox.checked); updateDirty(); }); field.append(checkbox, el('span', {}, label)); if (key === 'confirmed') row.prepend(field); else checks.append(field); } row.classList.toggle('urgent-action',isUrgent(task)); row.append(checks); row.append(actionButton(encounter, task, false)); tasks.append(row); }
  appendActionManagement(tasks, encounter, false);
  tasks.append(correctionControls(encounter, true));
  tasks.append(doctorForm(() => renderEncounter()));
  const uncertainties = $('uncertainties'); uncertainties.replaceChildren(); if (encounter.uncertainties.length) { const box = el('div', { class: 'uncertainty-box' }); box.append(el('h4', {}, 'Details needing a human check')); for (const item of encounter.uncertainties) { const row = el('div', { class: 'uncertainty-row' }); const text = el('textarea', { rows: '2', 'aria-label': 'Unclear detail and correction' }); text.value = item.resolution || ''; text.placeholder = 'Enter the verified correction, or explain what remains unknown'; text.addEventListener('input', () => { item.resolution = text.value; item.resolved = false; checkbox.checked = false; updateDirty(); }); const field = el('label', { class: 'check-label' }); const checkbox = el('input', { type: 'checkbox' }); checkbox.checked = Boolean(item.resolved); checkbox.addEventListener('change', () => { item.resolved = checkbox.checked; updateDirty(); }); field.append(checkbox, el('span', {}, 'I reviewed the source and corrected this detail, or explicitly left it as unknown.')); row.append(el('p', {}, item.text), text, sourceLinks(item.sourceIds), field); box.append(row); } uncertainties.append(box, el('a',{href:'#record-voice-update',class:'button secondary'},'Clarify by voice'), correctionControls(encounter)); }
}
function correctionControls(encounter, voice = false) {
  const panel = el('div', {class:'team-action'});
  const request = el('button', {type:'button',class:'button secondary'}, voice ? 'Record a voice update' : 'Apply corrections with AI');
  if (voice) request.id = 'record-voice-update';
  const preview = el('div', {role:'status'});
  panel.append(request);
  if (voice) panel.append(el('p', {class:'fineprint'}, 'Dictate a correction, clarify a flagged detail, or ask to add an action. Consented audio goes to Gemini for preview.'));
  else panel.append(el('p', {class:'fineprint'}, 'Sends confirmed corrections, relevant transcript lines, the draft note and related actions to Gemini for preview.'));
  const stop = el('button', {type:'button',class:'button secondary',hidden:''}, 'Stop and preview');
  panel.append(stop, preview);
  const generate = audio => run(async () => {
    const corrections = encounter.uncertainties.filter(item => item.resolved && item.resolution?.trim());
    if (!voice && !corrections.length) { preview.textContent = 'Write and confirm at least one correction first.'; return; }
    const snapshot = JSON.stringify(encounter);
    request.disabled = true;
    preview.textContent = 'Preparing a preview…';
    try {
      const payload = {id:encounter.id,revision:encounter.revision,note:encounter.note};
      if (voice) {
        payload.audio = await blobBase64(audio);
        payload.mimeType = audio.type;
        payload.consent = true;
      } else payload.corrections = corrections;
      const proposal = await api(voice ? '/api/voice-update-preview' : '/api/correction-preview',{method:'POST',body:JSON.stringify(payload)});
      preview.replaceChildren();
      const approvals = [];
      const draft = voice ? structuredClone(encounter) : encounter;
      const newVoiceActions = [];
      const add = (label, before, after, apply) => {
        if (before === after) return;
        const row = el('div', {class:'team-action'});
        const check = el('input', {type:'checkbox'});
        const choice = el('label', {class:'check-label'});
        choice.append(check, document.createTextNode(label));
        row.append(choice,el('p',{},'Current: '+(before || '—')),el('p',{},'Proposed: '+(after || '—')));
        preview.append(row);
        approvals.push({check,apply});
      };
      for (const [key,value] of Object.entries(proposal.note)) add(noteLabels[key], encounter.note[key], value, () => {draft.note[key]=value;});
      for (const {id,...fields} of proposal.tasks) {
        const task = draft.tasks.find(item => item.id === id && !item.deleted);
        if (!task) continue;
        for (const [key,value] of Object.entries(fields)) add(task.title+' · '+({title:'Action',owner:'Delegated to',due:'Deadline'}[key]),task[key],value,()=>{
          task[key]=value;
          task.confirmed=false;
        });
      }
      for (const action of proposal.newActions || []) {
        add('Add action', '', [action.title, action.owner, action.due].filter(Boolean).join(' · '), () => newVoiceActions.push(action));
      }
      for (const {id,resolution} of proposal.resolutions || []) {
        const item = draft.uncertainties.find(detail => detail.id === id);
        if (item) add('Confirm clarification: '+item.text, item.resolved ? item.resolution : '', resolution, () => {
          item.resolution = resolution;
          item.resolved = true;
        });
      }
      if (!approvals.length) { preview.textContent = 'Gemini proposed no changes.'; return; }
      const accept = el('button',{type:'button',class:'button primary'},voice ? 'Apply and save selected changes' : 'Apply selected changes');
      accept.onclick = () => run(async () => {
        if (state.encounter !== encounter || JSON.stringify(encounter) !== snapshot) {
          preview.textContent = 'The draft changed. Generate a fresh preview.';
          return;
        }
        const selected = approvals.filter(item => item.check.checked);
        if (!selected.length) { message('Select at least one proposed change.',true); return; }
        newVoiceActions.length = 0;
        selected.forEach(item => item.apply());
        if (voice) {
          accept.disabled = true;
          try { state.encounter = await api('/api/encounters/'+encounter.id,{method:'PATCH',body:JSON.stringify({
            revision:draft.revision, note:draft.note, transcript:draft.transcript,
            tasks:draft.tasks, uncertainties:draft.uncertainties, newVoiceActions
          })}); } catch (error) { preview.textContent = error.message + ' Record a new voice update before applying again.'; return; }
          renderEncounter();
          message('Voice updates saved. Confirm any new or changed actions.');
          return;
        }
        renderEncounter();
        updateDirty();
        message('Selected changes applied to the draft. Review changed actions and save when ready.');
      });
      preview.append(accept);
    } catch (error) { preview.textContent = error.message; }
    finally { request.disabled = false; }
  });
  request.onclick = voice ? () => run(async () => {
    if (!$('consent').checked) { preview.textContent = 'Tick recording and processing consent in Capture first.'; return; }
    if (state.recorder?.state === 'recording' || state.cancelVoiceUpdate) { preview.textContent = 'Stop the other recording first.'; return; }
    const devices = navigator.mediaDevices;
    if (!devices?.getUserMedia || !window.MediaRecorder) { preview.textContent = 'Microphone recording requires a supported browser on HTTPS or localhost.'; return; }
    const deviceId = $('microphone-input').value;
    const stream = await requestMicrophone(options => devices.getUserMedia(deviceId ? {...options,audio:{deviceId:{exact:deviceId}}} : options));
    let recorder;
    try {
      const mimeType = ['audio/webm;codecs=opus','audio/mp4'].find(type => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream,mimeType ? {mimeType} : undefined);
      recorder.start();
    } catch (error) {
      stream.getTracks().forEach(track => track.stop());
      throw error;
    }
    const chunks = [];
    const timer = setTimeout(() => { if (recorder.state === 'recording') recorder.stop(); },60000);
    const cleanup = () => {
      clearTimeout(timer);
      stream.getTracks().forEach(track => track.stop());
      state.cancelVoiceUpdate = null;
      stop.hidden = true;
      request.disabled = false;
    };
    state.cancelVoiceUpdate = () => {
      recorder.onstop = null;
      if (recorder.state === 'recording') recorder.stop();
      cleanup();
    };
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      cleanup();
      if (!$('consent').checked || state.encounter !== encounter) { preview.textContent = 'Recording discarded.'; return; }
      const audio = new Blob(chunks,{type:recorder.mimeType});
      if (!audio.size || audio.size > 3*1024*1024) { preview.textContent = 'No usable audio captured. Try a shorter update.'; return; }
      generate(audio);
    };
    stop.onclick = () => { if (recorder.state === 'recording') recorder.stop(); };
    request.disabled = true;
    stop.hidden = false;
    preview.textContent = 'Listening… Speak your update, then select Stop and preview. Recording stops after one minute.';
  }) : () => generate();
  return panel;
}

async function saveEncounter(reviewed = false) { if (!state.encounter) throw new Error('Create a draft first.'); const e = state.encounter; if (reviewed && e.patientId) { const tasks = e.tasks.filter(t => !t.deleted && (!t.confirmed || !t.title.trim())).length; const details = e.uncertainties.filter(u => !u.resolved || !u.resolution?.trim()).length; if (tasks || details) { $('tasks').scrollIntoView({block:'center'}); throw new Error(`Review still needed: ${tasks} action(s) to confirm and ${details} detail(s) to clarify. Save changes keeps your draft on the Team board.`); } } state.encounter = await api(`/api/encounters/${e.id}`, { method: 'PATCH', body: JSON.stringify({ revision: e.revision, transcript: e.transcript, note: e.note, tasks: e.tasks, uncertainties: e.uncertainties, reviewed }) }); renderEncounter(); message(reviewed ? 'Reviewed note shared. Open the team session to see the update, then preview it in the mock EHR.' : 'Changes saved. The team session will see this update.'); }
async function newEncounter(mode) { if(mode!=='demo' && !state.confirmedPatient) throw new Error('Choose or create a patient and confirm their ID first.'); if (state.recorder?.state === 'recording') throw new Error('Stop the recording before generating a draft.'); if (!$('consent').checked) throw new Error('Confirm processing consent before continuing.'); const confirmedPatient = state.confirmedPatient; let captureAudio = state.audio; const payload = { mode, consent: true, retainAudio: $('retain-audio').checked, language: $('language').value }; if (mode === 'audio') { if (!state.audio && state.mode === 'upload') selectUploadedRecording(); if (!state.audio) throw new Error('Record or upload audio first.'); captureAudio = state.audio; payload.mimeType = state.mimeType; payload.audio = await blobBase64(captureAudio); } if (mode === 'text') { payload.text = $('typed-notes').value.trim(); if (!payload.text) throw new Error('Enter a saved transcript or typed notes first.'); } message(mode === 'demo' ? 'Loading prepared fictional demo…' : 'Gemini is processing your recording or notes. Longer recordings may take up to 3 minutes. Keep this tab open; your input stays here if processing fails.'); state.encounter = await api('/api/encounters', { method: 'POST', body: JSON.stringify(payload) }); if (confirmedPatient) state.encounter = await api(`/api/encounters/${state.encounter.id}`, { method: 'PATCH', body: JSON.stringify({ revision: state.encounter.revision, patientId: confirmedPatient.id }) }); if (mode === 'audio' && payload.retainAudio && $('retain-audio').checked) sessionAudio.set(state.encounter.id, captureAudio); renderEncounter(); message(mode === 'demo' ? 'Prepared fictional demo loaded. Listen to the sample, review the source, and correct the report deadline.' : 'Draft ready. Review every clinical detail and proposed action before sharing.'); $('encounter-workspace').scrollIntoView({ behavior: 'smooth', block: 'start' }); if (!$('retain-audio').checked) { state.audio = null; clearPreview(); } }
function blobBase64(blob) { return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new Error('Could not read audio.')); reader.readAsDataURL(blob); }); }
function clearPreview() { if (state.previewURL) URL.revokeObjectURL(state.previewURL); state.previewURL = null; $('audio-preview').removeAttribute('src'); $('audio-preview').hidden = true; }
function setAudio(blob, mimeType) { state.audio = blob; state.mimeType = mimeType.split(';')[0] || 'audio/webm'; clearPreview(); if ($('retain-audio').checked) { state.previewURL = URL.createObjectURL(blob); $('audio-preview').src = state.previewURL; $('audio-preview').hidden = false; } }
async function refreshMicrophones(requestAccess = false) {
  const devices = navigator.mediaDevices;
  if (!devices?.enumerateDevices) throw new Error('Microphone selection requires HTTPS or localhost.');
  const picker = $('microphone-input');
  if (requestAccess && state.recorder?.state === 'recording') throw new Error('Stop recording before checking microphones.');
  if (requestAccess) {
    const stream = await requestMicrophone(options => devices.getUserMedia(options));
    stream.getTracks().forEach(track => track.stop());
  }
  const current = picker.value;
  const inputs = (await devices.enumerateDevices()).filter(device => device.kind === 'audioinput' && device.deviceId && device.deviceId !== 'default');
  picker.replaceChildren(el('option', {value:''}, 'System default'));
  inputs.forEach((device,index) => picker.append(el('option', {value:device.deviceId}, device.label || 'Microphone '+(index+1))));
  picker.value = inputs.some(device => device.deviceId === current) ? current : '';
  if (current && !picker.value) message('The selected microphone disconnected. Reconnect it or choose another input.', true);
}
$('refresh-microphones').onclick = () => run(async () => {
  await refreshMicrophones(true);
  message('Microphone list updated.');
});
navigator.mediaDevices?.addEventListener('devicechange', () => refreshMicrophones().catch(() => {}));
refreshMicrophones().catch(() => {});

async function startRecording() { if(!state.confirmedPatient) throw new Error('Choose or create a patient and confirm their ID first.'); if (state.cancelVoiceUpdate) throw new Error('Stop the action voice update first.'); if (!$('consent').checked) throw new Error('Confirm consent before recording.'); if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Recording requires a supported browser on HTTPS or localhost. You can upload audio instead.'); const deviceId = $('microphone-input').value;
state.stream = await requestMicrophone(options => navigator.mediaDevices.getUserMedia(deviceId ? {...options,audio:{deviceId:{exact:deviceId}}} : options)); const chunks = []; state.recorder = createAudioRecorder(state.stream); state.recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); }; state.recorder.onstop = () => { const blob = new Blob(chunks, { type: state.recorder.mimeType }); state.stream.getTracks().forEach(track => track.stop()); $('start-recording').hidden = false; $('stop-recording').hidden = true; $('record-panel').classList.remove('recording'); if (!blob.size || blob.size > 12 * 1024 * 1024) { state.audio = null; message('Recording is over 12 MB. Record a shorter excerpt.', true); return; } setAudio(blob, blob.type); $('record-status').textContent = 'Recording ready to review.'; message('Audio captured locally. Select Generate draft to send it to Gemini.'); }; state.recorder.onerror = () => {discardCapture(state); clearPreview(); $('start-recording').hidden=false; $('stop-recording').hidden=true; $('record-panel').classList.remove('recording'); message('Recording failed. Try again or upload a recording.',true);}; try {state.recorder.start();} catch(error) {discardCapture(state);throw error;} $('record-status').textContent = 'Listening to the encounter…'; $('start-recording').hidden = true; $('stop-recording').hidden = false; $('record-panel').classList.add('recording'); }
function resetCapture() { state.cancelVoiceUpdate?.();
 discardCapture(state); clearPreview(); $('typed-notes').value=''; $('audio-upload').value=''; $('upload-picker-label').hidden=true; $('upload-picker').replaceChildren(); $('upload-status').textContent=''; $('consent').checked=false; $('retain-audio').checked=false; $('start-recording').hidden=false; $('stop-recording').hidden=true; $('record-panel').classList.remove('recording'); $('record-status').textContent='A moment to listen.';
}
function switchMode(mode) { if (state.recorder?.state === 'recording') { message('Stop recording before switching inputs.', true); return; } state.mode = mode; for (const button of document.querySelectorAll('[data-mode]')) button.setAttribute('aria-selected', String(button.dataset.mode === mode)); for (const key of ['record', 'upload', 'text']) $(`${key}-panel`).hidden = key !== mode; state.audio = null; clearPreview(); $('audio-upload').value = ''; $('upload-picker-label').hidden=true; $('upload-picker').replaceChildren(); $('upload-status').textContent = ''; $('process-audio').textContent = mode === 'text' ? 'Generate from notes →' : 'Generate draft →'; }
function startVoiceCommand() { const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition; if (!Recognition) { message('Live command recognition is not available in this browser. Enter “bed twelve” in the patient search, or use manual selection.', true); return; } const recognition = new Recognition(); recognition.lang = 'en-IN'; recognition.interimResults = false; recognition.onstart = () => message('Listening for an English navigation command. Say “Next patient, bed twelve”.'); recognition.onresult = event => { if (state.busy) return; resetCapture(); const text = event.results[0][0].transcript; $('patient-search').value = text; run(async () => { const matches = await api(`/api/match?q=${encodeURIComponent(text)}`); state.encounter = null; state.confirmedPatient = null; syncCaptureGate(); $('patient-confirmation').hidden = true; renderEncounter(); renderPatients(matches, true); message(`Heard “${text}”. Confirm the patient ID before linking.`); }); }; recognition.onerror = event => message(`Voice command unavailable: ${event.error}. You can type the bed or name instead.`, true); recognition.start(); }
let teamSnapshot = '';
let doctorFilter = '';
let doctors = [];

function doctorPicker(selected = '') {
  const picker = el('select', {'data-doctor-picker':''});
  picker.append(el('option', {value:''}, 'All doctors'));
  for (const doctor of doctors) picker.append(el('option', {value:doctor.name}, doctor.name+' · '+doctor.designation));
  if (selected && !doctors.some(d => d.name === selected)) picker.append(el('option', {value:selected}, selected+' · Previous assignment'));
  picker.value = selected || '';
  return picker;
}

function delegationPicker(selected) {
  const picker = doctorPicker(selected);
  const addOption = el('option', {}, 'Add a new doctor…');
  picker.append(addOption);
  const form = doctorForm(doctor => {
    picker.value = doctor.name;
    form.hidden = true;
    picker.dispatchEvent(new Event('input', {bubbles:true}));
    picker.focus();
  }, true);
  form.hidden = true;
  picker.onchange = () => {
    form.hidden = !addOption.selected;
    if (!form.hidden) form.querySelector('input').focus();
  };
  return {picker, addOption, form};
}

function doctorForm(refresh, inline = false) {
  const details = el(inline ? 'div' : 'details', {class:'team-action'});
  if (!inline) details.append(el('summary', {}, 'Add a doctor'));
  const form = el('form', {class:'team-controls'});
  const name = el('input', {required:'',maxlength:'200'});
  const designation = el('input', {required:'',maxlength:'120'});
  const nameLabel = el('label', {}, 'Doctor name');
  const designationLabel = el('label', {}, 'Designation');
  nameLabel.append(name);
  designationLabel.append(designation);
  form.append(nameLabel, designationLabel, el('button', {type:'submit',class:'button secondary'}, 'Save doctor'));
  form.onsubmit = event => {
    event.preventDefault();
    run(async () => {
      if (!inline && state.dirty) throw new Error('Save your current encounter edits before adding a doctor.');
      const doctor = await api('/api/doctors',{method:'POST',body:JSON.stringify({name:name.value,designation:designation.value})});
      doctors = await api('/api/doctors');
      for (const picker of document.querySelectorAll('[data-doctor-picker]')) {
        if (![...picker.options].some(option => option.value === doctor.name)) {
          const option = el('option', {value:doctor.name}, doctor.name+' · '+doctor.designation);
          const add = [...picker.options].find(item => item.textContent === 'Add a new doctor…');
          picker.insertBefore(option, add || null);
        }
      }
      form.reset();
      await refresh(doctor);
      message('Doctor saved to the team roster.');
    });
  };
  details.append(form);
  return details;
}

let teamLoad = 0;

async function refreshTeam(force = false) {
  const load = ++teamLoad;
  const [allEncounters, patients, roster] = await Promise.all([api('/api/encounters'), api('/api/patients'), api('/api/doctors')]);
  if (load !== teamLoad) return;
  const root = $('team-encounters');
  if (!force && (state.busy || root.contains(document.activeElement))) return;
  const encounters = allEncounters.filter(e => e.patientId);
  const snapshot = JSON.stringify([doctorFilter, roster, patients, encounters.map(e => [e.id, e.revision])]);
  if (!force && snapshot === teamSnapshot) return;
  teamSnapshot = snapshot;
  const expanded = new Set([...root.querySelectorAll('details[open][data-key]')].map(node => node.dataset.key));
  root.replaceChildren();
  doctors = roster;
  const panel = el('section', {class:'card team-card'});
  const label = el('label', {}, 'Show actions for ');
  const filter = doctorPicker(doctorFilter);
  label.append(filter);
  filter.onchange = () => { doctorFilter = filter.value; run(() => refreshTeam(true)); };
  panel.append(label, doctorForm(() => refreshTeam(true)));
  root.append(panel);

  let visible = 0;
  for (const patientId of new Set(encounters.map(entry => entry.patientId))) {
    const entries = encounters.filter(entry => entry.patientId === patientId);
    const patient = patients.find(item => item.id === patientId);
    const tasks = entries.flatMap(entry => entry.tasks.filter(task => !task.deleted).map(task => ({entry,task})));
    const pending = tasks.filter(({task}) => !task.done && (!doctorFilter || task.owner === doctorFilter));
    const completed = tasks.filter(({task}) => task.done);
    if (doctorFilter && !pending.length) continue;
    visible++;
    const card = el('details', {class:'card team-card','data-key':patientId});
    card.open = expanded.has(patientId) || Boolean(doctorFilter);
    card.append(el('summary', {}, (patient ? patient.name+' · Bed '+patient.bed : patientId)+' · '+pending.length+' pending'));
    const addGroup = (title, actions) => {
      const key = patientId+title;
      const group = el('details', {class:'team-action','data-key':key});
      group.open = expanded.has(key) || Boolean(doctorFilter) || (title === 'Urgent pending' && actions.length > 0);
      group.append(el('summary', {}, title+' ('+actions.length+')'));
      for (const {entry,task} of actions) group.append(teamAction(entry,task));
      card.append(group);
    };
    const urgent = pending.filter(({task}) => isUrgent(task));
    if (urgent.length) {
      card.open = true;
      addGroup('Urgent pending',urgent);
    }
    addGroup('Pending',pending.filter(({task}) => !isUrgent(task)));
    if (!doctorFilter) {
      addGroup('Completed',completed);
      for (const entry of entries) {
        card.append(el('a',{href:'./?encounter='+encodeURIComponent(entry.id),class:'button secondary'},entry.reviewed?'Open reviewed note':'Continue draft review'));
        appendActionManagement(card,entry,true);
      }
    }
    root.append(card);
  }
  if (!visible) root.append(el('p', {}, doctorFilter ? 'No pending actions for this doctor.' : 'No patient-linked encounters yet.'));
}

async function changeAction(encounter, change, team) {
  const draftEdits = !team && state.dirty
    ? {transcript:encounter.transcript, note:encounter.note, tasks:encounter.tasks, uncertainties:encounter.uncertainties}
    : {};
  const updated = await api('/api/encounters/'+encounter.id, {
    method:'PATCH', body:JSON.stringify({revision:encounter.revision, ...draftEdits, teamTask:change})
  });
  if (team) {
    if (change.operation === 'add') {
      const patient = [...$('team-encounters').querySelectorAll('details[data-key]')].find(node => node.dataset.key === updated.patientId+'Pending');
      if (patient) patient.open = true;
    }
    await refreshTeam(true);
  }
  else { state.encounter = updated; renderEncounter(); }
  message(change.operation === 'delete' ? 'Moved to Deleted actions.' : change.operation === 'restore' ? 'Action restored.' : 'Action added.');
}

function actionButton(encounter, task, team) {
  const operation = task.deleted ? 'restore' : 'delete';
  const button = el('button', {type:'button', class:'button secondary', 'aria-label':operation+' '+task.title}, task.deleted ? 'Restore' : 'Delete');
  button.onclick = () => run(() => changeAction(encounter, {id:task.id,operation}, team));
  return button;
}

function appendActionManagement(root, encounter, team) {
  const form = el('form', {class:'team-controls'});
  const label = el('label', {}, 'New action');
  const title = el('input', {required:'', maxlength:'1000', placeholder:'What needs to be done?'});
  label.append(title);
  form.append(label, el('button', {type:'submit', class:'button primary'}, 'Add action'));
  form.onsubmit = event => {
    event.preventDefault();
    run(async () => {
      errorText.textContent = '';
      try { await changeAction(encounter, {operation:'add',title:title.value}, team); }
      catch (error) { errorText.textContent = error.message; }
    });
  };
  const errorText = el('p', {role:'alert'});
  form.append(errorText);
  root.append(form);
  const deleted = encounter.tasks.filter(task => task.deleted);
  if (!deleted.length) return;
  const archive = el('details', {class:'team-action'});
  archive.append(el('summary', {}, 'Deleted actions ('+deleted.length+')'));
  for (const task of deleted) {
    const row = el('div', {class:'team-controls'});
    row.append(el('span', {}, task.title), actionButton(encounter, task, team));
    archive.append(row);
  }
  root.append(archive);
}

function teamAction(encounter, task) {
  const row = el('div', {class:isUrgent(task) ? 'team-action urgent-action' : 'team-action'});
  if (isUrgent(task)) row.append(urgentBadge());
  row.append(actionButton(encounter, task, true), el('strong', {}, task.title), el('small', {}, task.due ? 'Due: '+task.due : 'No deadline recorded'));
  if (!task.confirmed) {
    row.append(el('p', {}, 'Confirm this action in Ward rounds to assign it, mark it done or attach a result.'));
    return row;
  }

  const save = async change => {
    try {
      await api('/api/encounters/'+encounter.id, {method:'PATCH',body:JSON.stringify({revision:encounter.revision,teamTask:{id:task.id,...change}})});
    } catch (error) {
      await refreshTeam(true);
      throw error;
    }
    await refreshTeam(true);
    message('Action updated for the team.');
  };
  const controls = el('div', {class:'team-controls'});
  const ownerLabel = el('label', {}, 'Delegated to');
  const {picker:owner, addOption, form:doctorFields} = delegationPicker(task.owner);
  ownerLabel.append(owner);
  const assign = el('button', {type:'button',class:'button secondary'}, 'Save delegation');
  assign.onclick = () => run(() => { if (addOption.selected) throw new Error('Save the new doctor first.'); return save({owner:owner.value}); });

  const urgentLabel = el('label', {class:'check-label'});
  const urgent = el('input', {type:'checkbox'});
  urgent.checked = isUrgent(task);
  urgent.onchange = () => run(() => save({urgent:urgent.checked}));
  urgentLabel.append(urgent, document.createTextNode('Urgent'));

  const doneLabel = el('label', {class:'check-label'});
  const done = el('input', {type:'checkbox'});
  done.checked = task.done;
  done.onchange = () => run(() => save({done:done.checked}));
  doneLabel.append(done, document.createTextNode('Done'));

  const resultLabel = el('label', {}, 'Result file');
  const file = el('input', {type:'file', accept:'.pdf,.png,.jpg,.jpeg,.txt'});
  const upload = el('button', {class:'button secondary'}, task.result ? 'Replace result' : 'Upload result');
  upload.onclick = () => run(async () => {
    const selected = file.files[0];
    if (!selected || selected.size > 2 * 1024 * 1024) throw new Error('Choose a result file up to 2 MB.');
    await save({result:{name:selected.name,type:selected.type,data:await blobBase64(selected)}});
  });
  resultLabel.append(file);
  const typedLabel = el('label', {class:'team-result-text'}, 'Typed result / Status');
  const typedResult = el('textarea', {rows:'3', maxlength:'4000', placeholder:'Enter the result or a short update'});
  typedResult.value = task.resultText || '';
  typedLabel.append(typedResult);
  const saveResult = el('button', {class:'button secondary'}, 'Save result / status');
  saveResult.onclick = () => run(() => save({resultText:typedResult.value}));
  const deadline = el('div', {class:'team-deadline'});
  let due = task.due || '';
  const saveDue = el('button', {type:'button',class:'button secondary'}, 'Save deadline');
  saveDue.disabled = true;
  deadline.append(el('strong', {}, 'Deadline'), duePicker(due, value => {
    due = value;
    saveDue.disabled = false;
  }), saveDue);
  saveDue.onclick = () => run(() => save({due}));
  controls.append(ownerLabel, doctorFields, assign, deadline, urgentLabel, doneLabel, typedLabel, saveResult, resultLabel, upload);
  if (task.result) {
    const download = el('button', {class:'button secondary'}, 'Download '+task.result.name);
    download.onclick = () => {
      const bytes = Uint8Array.from(atob(task.result.data), char => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], {type:task.result.type}));
      el('a', {href:url,download:task.result.name}).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    controls.append(download);
  }
  row.append(controls);
  return row;
}
async function init() { try { const [status, patients, roster] = await Promise.all([api('/api/status'), api('/api/patients'), api('/api/doctors')]); doctors = roster; state.patients = patients; $('api-status').textContent = status.geminiConfigured ? 'Gemini key configured' : 'Demo ready · key not set'; renderPatients(patients); if (new URLSearchParams(location.search).has('team')) { $('round-view').hidden = true; $('team-view').hidden = false; $('page-title').textContent = 'One team. A shared plan.'; await refreshTeam(); setInterval(() => refreshTeam().catch(error => message(error.message, true)), 3000); } else { const id = new URLSearchParams(location.search).get('encounter'); if (id) { state.encounter = (await api('/api/encounters')).find(e => e.id === id) || null; if (!state.encounter) throw new Error('Encounter not found.'); state.confirmedPatient = patients.find(p => p.id === state.encounter.patientId) || null; renderPatientConfirmation(); renderEncounter(); $('encounter-workspace').scrollIntoView(); } } } catch (error) { message(error.message, true); } }
$('search-patient').addEventListener('click', () => run(searchPatients)); $('patient-search').addEventListener('keydown', event => { if (event.key === 'Enter') run(searchPatients); }); $('voice-command').addEventListener('click', startVoiceCommand); $('next-patient').addEventListener('click', () => { if (state.busy) { message('Wait for the current operation before changing patients.', true); return; } resetCapture(); state.encounter = null; state.candidate = null; state.confirmedPatient = null; syncCaptureGate(); $('patient-confirmation').hidden = true; $('patient-search').value = ''; renderEncounter(); renderPatients(state.patients); message('Ready for the next patient. Existing saved drafts remain on the team board.'); });
$('patient-form').addEventListener('submit', event => { event.preventDefault(); run(async () => { const data = Object.fromEntries(new FormData(event.target)); data.age = Number(data.age); const patient = await api('/api/patients', { method: 'POST', body: JSON.stringify(data) }); state.patients = await api('/api/patients'); renderPatients(state.patients); selectCandidate(patient); event.target.reset(); }); });
document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => switchMode(button.dataset.mode))); $('run-demo')?.addEventListener('click', () => run(() => newEncounter('demo'))); $('process-audio').addEventListener('click', () => run(() => newEncounter(state.mode === 'text' ? 'text' : 'audio'))); $('start-recording').addEventListener('click', () => run(startRecording)); $('stop-recording').addEventListener('click', () => { if (state.recorder?.state === 'recording') state.recorder.stop(); });
function selectUploadedRecording() { if(!state.confirmedPatient) { message('Choose or create a patient and confirm their ID first.',true); return; }
  const file = $('audio-upload').files[Number($('upload-picker').value)];
  state.audio = null;
  clearPreview();
  $('upload-status').textContent = '';
  if (!file) return; if (!file.size || file.size > 12 * 1024 * 1024) { state.audio = null; message('Choose a nonempty audio recording smaller than 12 MB.', true); return; } let mime; try {mime=audioMime(file);} catch(error) {message(error.message,true);return;} setAudio(file,mime); $('upload-status').textContent = `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB · ready`;
}
$('upload-picker').onchange = selectUploadedRecording;
$('audio-upload').onchange = () => {
  const files = [...$('audio-upload').files];
  $('upload-picker').replaceChildren(...files.map((file,index) => el('option', {value:String(index)}, file.name)));
  $('upload-picker-label').hidden = files.length < 2;
  selectUploadedRecording();
};

$('retain-audio').addEventListener('change', () => { if (!$('retain-audio').checked) { clearPreview(); if(state.encounter && sessionAudio.delete(state.encounter.id)) { $('transcript').querySelector('audio')?.remove(); if(state.historyAudioURL) URL.revokeObjectURL(state.historyAudioURL); state.historyAudioURL = null; } } else if (state.audio) setAudio(state.audio, state.mimeType); }); $('save-draft').addEventListener('click', () => run(() => saveEncounter(false))); $('review-note').addEventListener('click', () => run(() => saveEncounter(true))); $('reload-encounter').addEventListener('click', () => run(async () => { if (!state.encounter) return; const encounters = await api('/api/encounters'); state.encounter = encounters.find(e => e.id === state.encounter.id); if (!state.encounter) throw new Error('This encounter no longer exists.'); renderEncounter(); message('Loaded the latest saved version.'); })); $('refresh-team').addEventListener('click', () => run(() => refreshTeam(true))); window.addEventListener('beforeunload', event => { state.cancelVoiceUpdate?.(); state.stream?.getTracks().forEach(track => track.stop()); if (state.dirty) { event.preventDefault(); event.returnValue = ''; } });
init();
