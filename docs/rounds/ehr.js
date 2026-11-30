import {auditFetch as fetch} from './audit-api.js?v=20261130-patient-first';
const fields=['history','examination','medicines','allergies','suspectedADR','assessment','prescriptions','plan'];
export function prepareMapping(encounter,patientId){
 if(encounter?.reviewed!==true)throw new Error('Only a reviewed note can be filled.');
 if(!patientId||encounter.patientId!==patientId)throw new Error('Patient ID mismatch. Open the confirmed patient chart.');
 const mapped={};
 for(const field of fields){if(typeof encounter.note?.[field]!=='string')throw new Error('The note is incomplete.');mapped[field]=encounter.note[field];}
 return mapped;
}

if(typeof document!=='undefined'){
 const $=id=>document.getElementById(id);
 let patients=[],encounters=[],preview=null;
 const message=(text,error=false)=>{$('status').textContent=text;$('status').className=error?'error':'';};
 const invalidate=()=>{preview=null;$('mapping-preview').hidden=true;};
 async function load(){
  invalidate();
  try{
   const responses=await Promise.all([fetch('/api/patients'),fetch('/api/encounters')]);
   if(responses.some(r=>!r.ok))throw new Error('Could not load notes.');
   [patients,encounters]=await Promise.all(responses.map(r=>r.json()));
   const selected=$('patient-id').value;
   $('patient-id').replaceChildren(new Option('Select a patient ID',''));
   for(const p of patients)$('patient-id').add(new Option(`${p.id} · ${p.name} · Bed ${p.bed}`,p.id));
   $('patient-id').value=selected;
   $('encounter-id').replaceChildren(new Option('Choose a reviewed note',''));
   for(const e of encounters.filter(e=>e.reviewed))$('encounter-id').add(new Option(`${e.patientId} · revision ${e.revision} · ${new Date(e.createdAt).toLocaleTimeString()}`,e.id));
   message(encounters.some(e=>e.reviewed)?'Reviewed notes loaded. Confirm the chart ID before previewing.':'No reviewed notes yet. Review an encounter in WardScribe first.');
  }catch(e){message(e.message,true);}
 }
 $('patient-id').addEventListener('change',()=>{
  invalidate();for(const f of fields)$(f).value='';$('save-status').textContent='No note saved.';
  const p=patients.find(p=>p.id===$('patient-id').value);
  $('patient-meta').textContent=p?`${p.id} · Bed ${p.bed} · ${p.gender} · Age ${p.age}`:'Confirm the ID, bed and recorded gender.';
 });
 $('encounter-id').addEventListener('change',invalidate);
 $('refresh').addEventListener('click',load);
 $('preview').addEventListener('click',()=>{
  invalidate();
  try{
   const e=encounters.find(e=>e.id===$('encounter-id').value);
   const mapped=prepareMapping(e,$('patient-id').value);
   preview={id:e.id,revision:e.revision,patientId:e.patientId,mapped};
   $('preview-title').textContent=`Confirmed patient ${e.patientId} · revision ${e.revision}`;
   $('preview-text').textContent=fields.map(f=>`${f}\n${mapped[f]}`).join('\n\n');
   $('mapping-preview').hidden=false;message('Review all mapped fields, then choose Fill these fields.');
  }catch(e){message(e.message,true);}
 });
 $('fill').addEventListener('click',async()=>{
  const accepted=preview;if(!accepted)return;
  $('fill').disabled=true;
  try{
   const response=await fetch('/api/encounters');if(!response.ok)throw new Error('Could not recheck the note.');
   const latest=(await response.json()).find(e=>e.id===accepted.id);
   const mapped=prepareMapping(latest,$('patient-id').value);
   if(latest.revision!==accepted.revision||JSON.stringify(mapped)!==JSON.stringify(accepted.mapped))throw new Error('The note changed. Refresh and preview the latest revision.');
   for(const f of fields)$(f).value=mapped[f];
   message('Reviewed note filled into the matching fictional chart. Nothing has been saved or signed.');invalidate();
  }catch(e){invalidate();message(e.message,true);}finally{$('fill').disabled=false;}
 });
 $('mock-save').addEventListener('click',()=>{
  $('save-status').textContent=$('patient-id').value?'Simulation only: these fields are visible in this browser. No record was stored or signed.':'Choose a patient chart first.';
 });
 load();
}
