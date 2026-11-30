import assert from 'node:assert/strict';
const base=process.env.BASE_URL||'http://localhost:4317';
async function api(path,body,method='POST'){
 const r=await fetch(base+path,body?{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
 const result=await r.json();assert.ok(r.ok,JSON.stringify(result));return result;
}
assert.match(await(await fetch(base)).text(),/WardScribe/);
assert.equal((await api('/api/match?q=Ravi')).length,2);
let e=await api('/api/encounters',{mode:'demo',language:'kn',consent:true});
assert.equal(e.patientId,null);
e=await api('/api/encounters/'+e.id,{revision:e.revision,patientId:'FIC-001'},'PATCH');
e.tasks[0].owner='Dr Demo';e.tasks[0].due='30 Nov 2026, 16:30 IST';e.tasks[0].confirmed=true;
e.uncertainties=e.uncertainties.map(u=>({...u,resolved:true,resolution:u.id==='U1'?'Unknown investigation; no repeat order created.':'Owner confirmed Dr Demo; due corrected to 30 Nov 2026 at 16:30 IST.'}));
e.note.plan='Dr Demo to review pending report at 16:30 IST on 30 Nov 2026. [L4; clinician correction] Repeat investigation remains unknown; no order created. [L5]';
e=await api('/api/encounters/'+e.id,{revision:e.revision,note:e.note,tasks:e.tasks,uncertainties:e.uncertainties,reviewed:true},'PATCH');
assert.equal(e.reviewed,true);
assert.equal((await api('/api/encounters')).find(x=>x.id===e.id).tasks[0].due,'30 Nov 2026, 16:30 IST');
console.log('PASS: page, ambiguous match, unlinked draft, confirmed ID, corrected checklist, reviewed note, second-session read.');
