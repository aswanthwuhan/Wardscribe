import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.js';
import http from 'node:http';

test('overlapping PATCH reads latest revision after receiving the body',async t=>{
 const server=createApp({persist:false});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const port=server.address().port,base=`http://127.0.0.1:${port}`;
 const e=await (await fetch(base+'/api/encounters',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mode:'demo',consent:true})})).json();
 let complete;const slowResult=new Promise(r=>{complete=r;});
 const slow=http.request({hostname:'127.0.0.1',port,path:'/api/encounters/'+e.id,method:'PATCH',headers:{'content-type':'application/json'}},r=>{r.resume();r.on('end',()=>complete(r.statusCode));});
 slow.write('{"revision":0,');await new Promise(r=>setTimeout(r,30));
 const fast=await fetch(base+'/api/encounters/'+e.id,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({revision:0,patientId:'FIC-002'})});assert.equal(fast.status,200);
 slow.end('"patientId":"FIC-001"}');assert.equal(await slowResult,409);
 const all=await(await fetch(base+'/api/encounters')).json();assert.equal(all[0].patientId,'FIC-002');
});

test('consent, patient identity, review and concurrent updates are enforced', async t => {
 const server=createApp({persist:false}); await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>server.close()); const base=`http://127.0.0.1:${server.address().port}`;
 const req=async(path,body,method='POST')=>{const r=await fetch(base+path,{method,headers:{'content-type':'application/json'},body:JSON.stringify(body)});return [r.status,await r.json()];};
 assert.equal((await req('/api/encounters',{mode:'demo'}))[0],400);
 let [status,e]=await req('/api/encounters',{mode:'demo',consent:true,language:'kn'});
 assert.equal(status,201); assert.equal(e.patientId,null); assert.equal(e.tasks[0].due,'15:00');
 const route='/api/encounters/'+e.id;
 assert.equal((await req(route,{revision:e.revision,reviewed:true},'PATCH'))[0],400);
 assert.equal((await req(route,{revision:e.revision,patientId:'wrong'},'PATCH'))[0],400);
 [,e]=await req(route,{revision:e.revision,patientId:'FIC-001'},'PATCH');
 assert.equal((await req(route,{revision:0,note:e.note},'PATCH'))[0],409);
 e.tasks[0].due='16:30'; e.tasks[0].owner='Dr Demo'; e.tasks[0].confirmed=true;
 e.uncertainties.forEach(u=>{u.resolved=true;u.resolution='Clarified with team: investigation not stated; no order added.';});
 [,e]=await req(route,{revision:e.revision,tasks:e.tasks,uncertainties:e.uncertainties,reviewed:true},'PATCH');
 assert.equal(e.reviewed,true);
 const team=await (await fetch(base+'/api/encounters')).json();
 assert.equal(team[0].tasks[0].due,'16:30');
 [,e]=await req(route,{revision:e.revision,note:{...e.note,plan:'Updated'}},'PATCH');
 assert.equal(e.reviewed,false,'editing invalidates review');
 const matches=await (await fetch(base+'/api/match?q=Ravi')).json(); assert.equal(matches.length,2);
 assert.equal((await (await fetch(base+'/api/match?q=Next%20patient%20bed%20twelve')).json())[0].id,'FIC-001');
 assert.equal((await req('/api/encounters',{mode:'audio',consent:true,audio:'AAAA',mimeType:'text/html'}))[0],400);
});
