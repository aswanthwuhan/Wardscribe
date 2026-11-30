import {prepareMapping,fields} from './mapping.js';
const $=id=>document.getElementById(id);
let encounters=[],preview=null;
const message=(text,error=false)=>{$('status').textContent=text;$('status').className=error?'error':'';};
const invalidate=()=>{preview=null;$('mapping').hidden=true;};
async function activeChart(){
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
 if(!tab?.id||tab.url!=='http://localhost:4317/ehr.html')throw new Error('Open http://localhost:4317/ehr.html in the active tab.');
 const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>document.getElementById('patient-id')?.value||''});
 return {tabId:tab.id,patientId:result.result};
}
async function load(){
 try{
  const response=await fetch('http://localhost:4317/api/encounters');if(!response.ok)throw new Error('Cannot read local encounters.');
  encounters=await response.json();$('encounter').replaceChildren(new Option('Choose a reviewed encounter',''));
  for(const e of encounters.filter(e=>e.reviewed))$('encounter').add(new Option(`${e.patientId} · revision ${e.revision}`,e.id));
  message('Only reviewed notes are listed. Patient ID must match the open chart.');
 }catch(e){message('Start WardScribe on localhost:4317. '+e.message,true);}
}
$('encounter').addEventListener('change',invalidate);
$('preview').addEventListener('click',async()=>{
 invalidate();
 try{
  const chart=await activeChart();const encounter=encounters.find(e=>e.id===$('encounter').value);
  const mapped=prepareMapping(encounter,chart.patientId);
  preview={...chart,id:encounter.id,revision:encounter.revision,mapped};
  $('patient').textContent=`Patient ${chart.patientId} · reviewed revision ${encounter.revision}`;
  $('note').textContent=fields.map(f=>`${f}\n${mapped[f]}`).join('\n\n');$('mapping').hidden=false;
  message('Review the fields above before filling.');
 }catch(e){message(e.message,true);}
});
$('fill').addEventListener('click',async()=>{
 const accepted=preview;if(!accepted)return;$('fill').disabled=true;
 try{
  const chart=await activeChart();if(chart.tabId!==accepted.tabId||chart.patientId!==accepted.patientId)throw new Error('The active chart changed. Preview again.');
  const response=await fetch('http://localhost:4317/api/encounters');if(!response.ok)throw new Error('Could not recheck reviewed note.');
  const latest=(await response.json()).find(e=>e.id===accepted.id);
  const mapped=prepareMapping(latest,chart.patientId);
  if(latest.revision!==accepted.revision||JSON.stringify(mapped)!==JSON.stringify(accepted.mapped))throw new Error('The note changed. Close and reopen the extension to preview it again.');
  const [result]=await chrome.scripting.executeScript({target:{tabId:chart.tabId},args:[chart.patientId,mapped],func:(patientId,note)=>{
   if(location.href!=='http://localhost:4317/ehr.html'||document.getElementById('patient-id')?.value!==patientId)return {error:'Patient chart changed. Nothing filled.'};
   const entries=Object.entries(note);if(entries.some(([key,value])=>!(document.getElementById(key) instanceof HTMLTextAreaElement)||typeof value!=='string'))return {error:'Mock EHR fields are missing. Nothing filled.'};
   for(const [key,value] of entries){const field=document.getElementById(key);field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));}
   return {ok:true};
  }});
  if(result.result?.error)throw new Error(result.result.error);
  invalidate();message('Filled the matching fictional chart. No save or signature was performed.');
 }catch(e){invalidate();message(e.message,true);}finally{$('fill').disabled=false;}
});
load();
