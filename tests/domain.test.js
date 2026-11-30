import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demo,validateContent,newEncounter,updateEncounter,patients} from '../lib/domain.js';
import {analyze} from '../lib/gemini.js';

test('unknown evidence and missing note sections fail closed',()=>{
 const d=demo('kn');d.tasks[0].sourceIds=['L900'];assert.throws(()=>validateContent(d),/evidence/);
 const incomplete=demo('ml');delete incomplete.note.allergies;assert.throws(()=>validateContent(incomplete),/text/);
});
test('reordered transcript IDs cannot silently relabel action evidence',()=>{
 const d=demo('en');d.transcript[0].id='L4';d.transcript[3].id='L1';assert.throws(()=>validateContent(d),/Transcript IDs/);
});
test('unidentified first person and obscured actions require clarification',()=>{
 const d=demo('en');d.tasks[0].owner='I';d.tasks.push({title:'[unclear]',owner:'',due:'tomorrow',sourceIds:['L5']});
 const result=validateContent(d);assert.equal(result.tasks[0].owner,'');assert.equal(result.tasks.length,1);assert.ok(result.uncertainties.some(u=>u.sourceIds.includes('L5')));
});
test('unclear transcript always gains review uncertainty',()=>{
 const d=demo('kn');d.uncertainties=[];const result=validateContent(d);
 assert.equal(result.uncertainties.length,1);assert.deepEqual(result.uncertainties[0].sourceIds,['L5']);
});
test('resolved uncertainty requires a written clarification',()=>{
 const e=newEncounter(validateContent(demo('kn')),'demo');
 const tasks=e.tasks.map(t=>({...t,confirmed:true}));
 const uncertainties=e.uncertainties.map(u=>({...u,resolved:true}));
 assert.throws(()=>updateEncounter(e,{revision:0,patientId:patients[0].id,tasks,uncertainties,reviewed:true},patients),/Clarify/);
});
test('duplicate task ids cannot erase a review item',()=>{
 const d=validateContent(demo('kn'));d.tasks.push({...d.tasks[0],id:'T2'});const e=newEncounter(d,'demo');
 assert.throws(()=>updateEncounter(e,{revision:0,tasks:[e.tasks[0],e.tasks[0]]},patients),/Duplicate/);
});
test('Gemini adapter validates response and keeps key in request header',async()=>{
 const previous=process.env.GEMINI_API_KEY;process.env.GEMINI_API_KEY='test-placeholder';
 try{
 let request;
 const result=await analyze({text:'Fictional fever',language:'en'},async(url,options)=>{request={url,options};return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify(demo('en'))}]}}]})};});
 assert.equal(result.tasks[0].confirmed,false);assert.equal(request.options.headers['x-goog-api-key'],'test-placeholder');assert.ok(!request.url.includes('test-placeholder'));
 await assert.rejects(()=>analyze({text:'x'},async()=>({ok:true,json:async()=>({candidates:[]})})),/incomplete/);
 await assert.rejects(()=>analyze({text:'x'},async()=>({ok:false,status:429})),/quota/);
 await assert.rejects(()=>analyze({text:'x'},async()=>({ok:false,status:503})),/temporarily unavailable.*503/i);
 }finally{if(previous===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=previous;}
});
test('Gemini distinguishes response timeout from a connection failure without retrying',async()=>{
 const previous=process.env.GEMINI_API_KEY;process.env.GEMINI_API_KEY='test-placeholder';
 try{
  let calls=0;
  await assert.rejects(()=>analyze({text:'x'},async()=>{calls++;throw Object.assign(new Error('expired'),{name:'TimeoutError'});}),/timed out.*may still have processed/i);
  assert.equal(calls,1);
  await assert.rejects(()=>analyze({text:'x'},async()=>{throw Object.assign(new Error('fetch failed'),{cause:{code:'ENOTFOUND'}});}),/connection.*ENOTFOUND/i);
 }finally{if(previous===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=previous;}
});

test('team can assign and complete confirmed actions and attach results without reopening review',()=>{
 const e=newEncounter(validateContent(demo('en')),'demo');
 e.patientId=patients[0].id;
 const change={teamTask:{id:e.tasks[0].id,owner:'Dr Demo',done:true,resultText:' Result reviewed. ',result:{name:'result.txt',type:'text/plain',data:'T0s='}},revision:0};
 assert.throws(()=>updateEncounter(e,change,patients),/Confirm this action/);
 e.tasks[0].confirmed=true;
 e.reviewed=true;
 const next=updateEncounter(e,change,patients);
 assert.equal(next.reviewed,true);
 assert.equal(next.tasks[0].owner,'Dr Demo');
 assert.equal(next.tasks[0].done,true);
 assert.equal(next.tasks[0].result.data,'T0s=');
 assert.equal(next.tasks[0].resultText,'Result reviewed.');
 const cleared=updateEncounter(next,{revision:1,teamTask:{id:e.tasks[0].id,resultText:''}},patients);
 assert.equal(cleared.tasks[0].resultText,'');
 assert.deepEqual(cleared.tasks[0].result,next.tasks[0].result);
 assert.throws(()=>updateEncounter(next,change,patients),/updated/);
});

test('saved transcript edits preserve evidence IDs and reopen review',()=>{
 const e=newEncounter(validateContent(demo('en')),'demo');
 e.reviewed=true;
 const transcript=e.transcript.map(line=>({...line}));
 transcript[0].text='Corrected wording';
 const next=updateEncounter(e,{revision:0,transcript},patients);
 assert.equal(next.transcript[0].text,'Corrected wording');
 assert.equal(next.transcript[0].id,e.transcript[0].id);
 assert.equal(next.reviewed,false);
 transcript[0].id='L99';
 assert.throws(()=>updateEncounter(e,{revision:0,transcript},patients),/original IDs/);
});

test('deleted actions retain results and can be restored alongside manual actions',()=>{
 const e=newEncounter(validateContent(demo('en')),'demo');
 e.patientId=patients[0].id;
 e.tasks[0].resultText='Keep this result';
 const change=(entry, teamTask)=>updateEncounter(entry,{revision:entry.revision,teamTask},patients);
 const removed=change(e,{operation:'delete',id:e.tasks[0].id});
 assert.equal(removed.tasks[0].deleted,true);
 const added=change(removed,{operation:'add',title:'Check report'});
 assert.equal(added.tasks[1].title,'Check report');
 assert.equal(added.tasks[1].manual,true);
 const restored=change(added,{operation:'restore',id:e.tasks[0].id});
 assert.equal(restored.tasks[0].deleted,false);
 assert.equal(restored.tasks[0].resultText,'Keep this result');
});

test('adding an action also saves pending Ward rounds edits in one revision',()=>{
 const e=newEncounter(validateContent(demo('en')),'demo');
 const next=updateEncounter(e,{revision:0,note:{...e.note,plan:'Edited plan'},teamTask:{operation:'add',title:'Call the team'}},patients);
 assert.equal(next.note.plan,'Edited plan');
 assert.equal(next.tasks.at(-1).title,'Call the team');
 assert.equal(next.revision,1);
});

test('accepted voice actions remain unconfirmed and selected clarifications persist',()=>{
 const e=newEncounter(validateContent(demo('en')),'demo');
 const uncertainties=e.uncertainties.map((item,index)=>index ? item : {...item,resolved:true,resolution:'The phrase remains unknown.'});
 const result=updateEncounter(e,{revision:0,uncertainties,newVoiceActions:[{title:'Check the pending report',due:'16:30'}]},patients);
 assert.equal(result.uncertainties[0].resolved,true);
 assert.equal(result.tasks.at(-1).title,'Check the pending report');
 assert.equal(result.tasks.at(-1).confirmed,false);
 assert.equal(result.reviewed,false);
});
