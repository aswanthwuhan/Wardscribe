import {setupProvider} from '../provider.js';
import {processedSamples} from '../prepared-samples.js';
import {demo,newEncounter,validateContent,updateEncounter,matchPatients,str,fail} from './domain.js';
import {analyze,model} from './gemini.js?v=20261130-patient-first';

const storageKey = 'wardscribe-fictional-audit-v2';
function initialState() {
  const patients = [1,2].map((number,index) => ({
    id:'DEMO-'+number,name:'Demo Patient '+number,bed:index ? '21' : '12',gender:'Not recorded',age:'—'
  }));
  const encounters = patients.map((patient,index) => {
    const content = validateContent(processedSamples['demo-'+(index+1)+'.mp4']);
    return {...newEncounter(content,'saved-audio'),id:'demo-'+(index+1),patientId:patient.id};
  });
  return {patients,encounters,doctors:[{name:'Dr Aswanth Krishnan',designation:'Resident'}]};
}
function load() {
  try {const saved=localStorage.getItem(storageKey);return saved ? JSON.parse(saved) : initialState();} catch {throw new Error('Saved demo data could not be read. Reset saved demo edits, or allow browser storage.');}
}
const json = (body,status=200) => new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const save = state => localStorage.setItem(storageKey,JSON.stringify(state));
const configured = () => Boolean(document.getElementById('audit-key')?.value.trim());
if(document.getElementById('audit-key')) setupProvider({keyId:'audit-key',modelId:'audit-model',statusId:'audit-provider-status',checkId:'audit-check',clearId:'audit-clear-key',showId:'audit-show'});
for(const event of ['input','click']) document.getElementById('audit-key')?.closest('section').addEventListener(event,()=>{
 document.getElementById('api-status').textContent=configured()?'Key entered · see connection status above':'Demo ready · key not set';
});
window.addEventListener('message',event=>{
 if(window.parent===window || event.source!==window.parent || event.origin!==location.origin || event.data?.type!=='wardscribe-config') return;
 if(typeof event.data.key!=='string' || typeof event.data.model!=='string') return;
 document.getElementById('audit-key').value=event.data.key;
 document.getElementById('audit-model').value=event.data.model;
 document.getElementById('audit-key').dispatchEvent(new Event('input',{bubbles:true}));
});
if(window.parent!==window) window.parent.postMessage({type:'wardscribe-ready'},location.origin);

document.getElementById('clear-audit')?.addEventListener('click',()=>{
  if (!confirm('Reset all fictional audit edits in this browser?')) return;
  localStorage.removeItem(storageKey);
  location.reload();
});

export async function auditFetch(path,options={}) {
  const url = new URL(path,location.href);
  if (!url.pathname.startsWith('/api/')) return fetch(path,options);
  try {
    const state=load();
    const body=options.body ? JSON.parse(options.body) : {};
    if (url.pathname==='/api/status') return json({geminiConfigured:configured(),model});
    if (url.pathname==='/api/encounters') {
      if (options.method!=='POST') return json(state.encounters);
      if (body.consent!==true) fail('Confirm consent for this fictional example.');
      const content = body.mode==='demo' ? validateContent(demo(body.language)) : await analyze(body);
      const encounter=newEncounter(content,body.mode);
      const latest=load();
      latest.encounters.unshift(encounter);
      save(latest);
      return json(encounter,201);
    }
    if (url.pathname==='/api/match') return json(matchPatients(url.searchParams.get('q')||'',state.patients));
    for (const table of ['patients','doctors']) {
      if (url.pathname!=='/api/'+table) continue;
      if (options.method!=='POST') return json(state[table]);
      const name=str(body.name,200).trim();
      if (!name) fail('Enter a name.');
      let item;
      if (table==='doctors') {
        const designation=str(body.designation,120).trim();
        if (!designation) fail('Enter a designation.');
        if (state.doctors.some(doctor=>doctor.name.toLowerCase()===name.toLowerCase())) fail('This doctor is already saved.',409);
        item={name,designation};
      } else {
        const bed=str(body.bed,30).trim();
        if (!bed) fail('Enter a bed.');
        item={id:'FIC-'+crypto.randomUUID().slice(0,8),name,bed,age:body.age,gender:body.gender};
      }
      state[table].push(item);
      save(state);
      return json(item,201);
    }
    const id = url.pathname.startsWith('/api/encounters/') ? url.pathname.split('/').at(-1) : body.id;
    const index=state.encounters.findIndex(entry=>entry.id===id);
    if (index < 0) fail('Encounter not found.',404);
    const entry=state.encounters[index];
    if (options.method==='PATCH') {
      const updated=updateEncounter(entry,body,state.patients);
      state.encounters[index]=updated;
      save(state);
      return json(updated);
    }
    if (body.revision!==entry.revision) fail('Reload the saved encounter first.',409);
    if (url.pathname==='/api/voice-update-preview') {
      if (body.consent!==true) fail('Confirm consent for this fictional recording.');
      const tasks=entry.tasks.filter(task=>!task.deleted).map(({id,title,owner,due})=>({id,title,owner,due}));
      const uncertainties=entry.uncertainties.map(({id,text})=>({id,text}));
      return json(await analyze({audio:body.audio,mimeType:body.mimeType.split(';')[0],text:JSON.stringify({note:body.note,tasks,uncertainties}),correction:{voice:true,tasks,uncertainties}}));
    }
    if (url.pathname==='/api/correction-preview') {
      const corrections=(body.corrections||[]).filter(edit=>edit.resolved && edit.resolution?.trim());
      if (!corrections.length) fail('Confirm a written correction first.');
      const sources=new Set(entry.uncertainties.filter(item=>corrections.some(edit=>edit.id===item.id)).flatMap(item=>item.sourceIds));
      const tasks=entry.tasks.filter(task=>!task.deleted&&task.sourceIds.some(id=>sources.has(id)));
      const text=JSON.stringify({corrections,note:body.note,tasks,transcript:entry.transcript.filter(line=>sources.has(line.id))});
      return json(await analyze({text,correction:{tasks}}));
    }
    fail('Unknown audit request.',404);
  } catch (error) { return json({error:error.message},error.status||400); }
}
