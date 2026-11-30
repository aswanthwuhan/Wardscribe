import {randomUUID} from 'node:crypto';

export const patients = [
 {id:'FIC-001',name:'Ravi Kumar',bed:'12',gender:'Male',age:48},
 {id:'FIC-002',name:'Ravi Kumar',bed:'21',gender:'Male',age:62}
];
export const sections=['history','examination','medicines','allergies','suspectedADR','assessment','prescriptions','plan'];
export function fail(message,status=400){const e=new Error(message);e.status=status;throw e;}
export function str(value,max=12000){if(typeof value!=='string'||value.length>max)fail('Invalid or oversized text.');return value;}
export function matchPatients(q,roster){
 q=q.toLowerCase().replace(/twelve/g,'12').replace(/twenty[ -]one/g,'21');
 const bed=q.match(/\bbed\s*(\d+)\b/);
 return bed?roster.filter(p=>p.bed===bed[1]):roster.filter(p=>q.trim()&&(p.name.toLowerCase().includes(q.trim())||p.id.toLowerCase()===q.trim()));
}
export function demo(language){
 const account=language==='ml'?'എനിക്ക് രണ്ടു ദിവസമായി പനിയുണ്ട്. I feel tired.':language==='en'?'I have had fever for two days. I feel tired.':'ನನಗೆ ಎರಡು ದಿನಗಳಿಂದ ಜ್ವರ ಇದೆ. I feel tired.';
 return {
  transcript:[{id:'L1',speaker:'Doctor',text:'Next patient, bed twelve.',unclear:false},{id:'L2',speaker:'Patient',text:account,unclear:false},{id:'L3',speaker:'Doctor',text:'On examination, findings have not been dictated. Current medicines and allergies need verification.',unclear:false},{id:'L4',speaker:'Doctor (identity unverified)',text:"I’ll review the pending report at three.",unclear:false},{id:'L5',speaker:'Doctor',text:'Repeat [unclear: ward noise] tomorrow.',unclear:true}],
  note:{history:'Patient reports fever for two days and tiredness. [L2]',examination:'Not dictated. [L3]',medicines:'Not verified. [L3]',allergies:'Not verified; do not interpret as no known allergies. [L3]',suspectedADR:'Not stated.',assessment:'Clinician assessment not stated.',prescriptions:'No new prescription dictated.',plan:'Review pending report; owner and time require confirmation. Repeat instruction obscured by noise: clarification needed. [L4, L5]'},
  tasks:[{id:'T1',title:'Review pending report',owner:'',due:'15:00',sourceIds:['L4'],confirmed:false,done:false}],
  uncertainties:[{id:'U1',text:'Ward noise obscures what should be repeated tomorrow. No order created.',sourceIds:['L5'],resolved:false,resolution:''},{id:'U2',text:'“I” and “at three” require owner and AM/PM/date confirmation.',sourceIds:['L4'],resolved:false,resolution:''}]
 };
}
export function validateContent(data){
 if(!data||!Array.isArray(data.transcript)||data.transcript.length<1||data.transcript.length>500)fail('A nonempty transcript is required.');
 const seen=new Set();
 const transcript=data.transcript.map((l,i)=>{const id=`L${i+1}`;if(l.id!==id)fail('Transcript IDs must be consecutive and preserve source order.');seen.add(id);return {id,speaker:str(l.speaker,120),text:str(l.text,6000),unclear:l.unclear===true};});
 const refs=v=>{if(!Array.isArray(v)||!v.length||v.some(id=>!seen.has(id)))fail('Every action or uncertainty needs valid transcript evidence.');return [...new Set(v)];};
 const note={};for(const key of sections)note[key]=str(data.note?.[key]);
 if(!Array.isArray(data.tasks)||data.tasks.length>100||!Array.isArray(data.uncertainties)||data.uncertainties.length>100)fail('Invalid actions or uncertainties.');
 const tasks=data.tasks.map((t,i)=>({id:`T${i+1}`,title:str(t.title,1000),owner:str(t.owner??'',200),due:str(t.due??'',200),sourceIds:refs(t.sourceIds),confirmed:false,done:false}));
 const uncertainties=data.uncertainties.map((u,i)=>({id:`U${i+1}`,text:str(u.text,2000),sourceIds:refs(u.sourceIds),resolved:false,resolution:''}));
 for(let i=tasks.length-1;i>=0;i--){
  const task=tasks[i];
  if(/^(i|me|myself|we|us|unknown|unidentified)$/i.test(task.owner.trim())){
   task.owner='';uncertainties.push({id:`U${uncertainties.length+1}`,text:'The speaker of this action is unidentified. Confirm the owner.',sourceIds:task.sourceIds,resolved:false,resolution:''});
  }
  if(/\bunclear\b|\bunintelligible\b|\binaudible\b|\[noise\]/i.test(task.title)){
   uncertainties.push({id:`U${uncertainties.length+1}`,text:'An obscured action was withheld from the checklist. Clarify the source before creating any order.',sourceIds:task.sourceIds,resolved:false,resolution:''});tasks.splice(i,1);
  }
 }
 for(const line of transcript.filter(l=>l.unclear))if(!uncertainties.some(u=>u.sourceIds.includes(line.id)))uncertainties.push({id:`U${uncertainties.length+1}`,text:'Unclear transcript phrase requires clarification.',sourceIds:[line.id],resolved:false,resolution:''});
 return {transcript,note,tasks,uncertainties};
}
export function newEncounter(content,mode){return {id:randomUUID(),revision:0,patientId:null,reviewed:false,mode,createdAt:new Date().toISOString(),...content};}
export function updateEncounter(old,patch,roster){
 if(patch.revision!==old.revision)fail('Another team member updated this encounter. Reload before saving.',409);
 if (patch.teamTask) {
  const change = patch.teamTask;
  const {teamTask, revision, ...draftEdits} = patch;
  const next = Object.keys(draftEdits).length
   ? updateEncounter(old, {revision, ...draftEdits}, roster)
   : structuredClone(old);
  const task = next.tasks.find(item => item.id === change.id);
  if (change.operation) {
   if (change.operation === 'add') {
    const title = str(change.title, 1000).trim();
    if (!title || next.tasks.length >= 200) fail('Enter an action and keep the encounter under 200 actions.');
    next.tasks.push({id:randomUUID(), title, owner:'', due:'', sourceIds:[], confirmed:true, done:false, manual:true});
   } else {
    if (!task || !['delete','restore'].includes(change.operation)) fail('Unknown action or operation.');
    task.deleted = change.operation === 'delete';
    if (!task.deleted && !task.confirmed) next.reviewed = false;
   }
   next.revision = old.revision + 1;
   next.updatedAt = new Date().toISOString();
   return next;
  }
  if (!next.patientId || !task?.confirmed || task.deleted) fail('Confirm this action in Ward rounds before updating it.');
  if (Object.hasOwn(change, 'owner')) task.owner = str(change.owner, 200).trim();
  if (Object.hasOwn(change, 'due')) task.due = str(change.due, 200).trim();
  if (Object.hasOwn(change, 'urgent')) {
   if (typeof change.urgent !== 'boolean') fail('Invalid urgency status.');
   task.urgent = change.urgent;
  }
  if (Object.hasOwn(change, 'done')) {
   if (typeof change.done !== 'boolean') fail('Invalid completion status.');
   task.done = change.done;
  }
  if (Object.hasOwn(change, 'resultText')) task.resultText = str(change.resultText, 4000).trim();
  if (change.result) {
   const {name, type, data} = change.result;
   const filename = str(name, 200).trim();
   if (!filename || !['application/pdf','image/png','image/jpeg','text/plain'].includes(type) ||
       typeof data !== 'string' || data.length > 2796204 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data) ||
       Buffer.from(data, 'base64').length > 2 * 1024 * 1024) fail('Choose a PDF, PNG, JPG or TXT file up to 2 MB.');
   task.result = {name: filename, type, data};
  }
  next.revision++;
  next.updatedAt = new Date().toISOString();
  return next;
 }
 const next=structuredClone(old);next.reviewed=false;
 if('patientId' in patch){if(!roster.some(p=>p.id===patch.patientId))fail('Confirm a valid patient ID.');next.patientId=patch.patientId;}
 if (Object.hasOwn(patch, 'transcript')) {
  if (!Array.isArray(patch.transcript) || patch.transcript.length !== old.transcript.length) fail('Transcript lines must keep their original IDs.');
  next.transcript = old.transcript.map((line, index) => {
   const edit = patch.transcript[index];
   if (edit?.id !== line.id) fail('Transcript lines must keep their original IDs.');
   const text = str(edit.text, 6000);
   if (!text.trim()) fail('Transcript line cannot be empty.');
   return {...line, text};
  });
 }
 if(patch.note){for(const key of sections)next.note[key]=str(patch.note[key]);}
 const updateItems=(key)=>{
  if(!Array.isArray(patch[key])||patch[key].length!==old[key].length)fail('Invalid review items.');
  next[key]=patch[key].map(item=>{
   const original=old[key].find(v=>v.id===item.id);if(!original)fail('Unknown review item.');
   if(key==='tasks')return {...original,title:str(item.title,1000),owner:str(item.owner,200),due:str(item.due,200),confirmed:item.confirmed===true,done:item.done===true,urgent:typeof item.urgent==='boolean'?item.urgent:original.urgent};
   return {...original,resolved:item.resolved===true,resolution:str(item.resolution??'',2000)};
  });
  if(new Set(next[key].map(x=>x.id)).size!==old[key].length)fail('Duplicate review items.');
 };
 if('tasks' in patch)updateItems('tasks');if('uncertainties' in patch)updateItems('uncertainties');
 if ('newVoiceActions' in patch) {
  if (!Array.isArray(patch.newVoiceActions) || patch.newVoiceActions.length > 20 || next.tasks.length + patch.newVoiceActions.length > 200) fail('Too many new actions.');
  for (const item of patch.newVoiceActions) {
   const title = str(item.title,1000).trim();
   if (!title) fail('Action title cannot be empty.');
   next.tasks.push({id:randomUUID(),title,owner:str(item.owner ?? '',200),due:str(item.due ?? '',200),sourceIds:[],confirmed:false,done:false,manual:true});
  }
 }
 if(patch.reviewed===true){
  if(!next.patientId)fail('Confirm patient ID before reviewing.');
  if(next.tasks.some(t=>!t.deleted && (!t.confirmed||!t.title.trim())))fail('Confirm each proposed action.');
  if(next.uncertainties.some(u=>!u.resolved||!u.resolution.trim()))fail('Clarify each uncertainty and record its resolution.');
  next.reviewed=true;
 }
 next.revision++;next.updatedAt=new Date().toISOString();return next;
}
