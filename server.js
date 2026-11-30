import http from 'node:http';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,extname,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {patients,matchPatients,demo,validateContent,newEncounter,updateEncounter,fail,str} from './lib/domain.js';
import {analyze,model} from './lib/gemini.js';

const root=dirname(fileURLToPath(import.meta.url));
const audioTypes=new Set(['audio/webm','audio/wav','audio/x-wav','audio/mpeg','audio/mp3','audio/mp4','audio/m4a','audio/ogg','audio/flac','audio/aac','audio/x-m4a']);
async function readBody(req){
 let size=0;const chunks=[];
 for await(const chunk of req){size+=chunk.length;if(size>17*1024*1024)fail('Audio limit is 12 MB.',413);chunks.push(chunk);}
 try{return JSON.parse(Buffer.concat(chunks).toString());}catch{fail('Invalid JSON body.');}
}
export function createApp({persist=true}={}){
 const file=resolve(process.env.DATA_DIR||resolve(root,'data'),'state.json');
 let state={patients:structuredClone(patients),encounters:[]};
 if(persist&&existsSync(file))state=JSON.parse(readFileSync(file,'utf8'));
 state.doctors ??= [{name:'Dr Aswanth Krishnan',designation:'Resident'}];
 const save=()=>{if(persist){mkdirSync(dirname(file),{recursive:true});writeFileSync(file,JSON.stringify(state,null,2),{mode:0o600});}};
 return http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  const json=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
  try{
   const url=new URL(req.url,'http://localhost');const path=url.pathname;
   if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
   if(path.startsWith('/api/')&& !['GET','HEAD'].includes(req.method)){
    const origin=req.headers.origin;
    if(origin&&origin!==`http://${req.headers.host}`&&origin!==`https://${req.headers.host}`)fail('Cross-origin writes are not allowed.',403);
    if(!req.headers['content-type']?.startsWith('application/json'))fail('JSON required.',415);
   }
   if(path==='/api/status'&&req.method==='GET')return json(200,{geminiConfigured:!!process.env.GEMINI_API_KEY,model});
   if(path==='/api/doctors'&&req.method==='GET')return json(200,state.doctors);
   if(path==='/api/doctors'&&req.method==='POST'){
    const body=await readBody(req);
    const name=str(body.name,200).trim(),designation=str(body.designation,120).trim();
    if(!name||!designation)fail('Enter a doctor name and designation.');
    if(state.doctors.some(doctor=>doctor.name.toLowerCase()===name.toLowerCase()))fail('This doctor is already saved.',409);
    const doctor={name,designation};
    state.doctors.push(doctor);save();return json(201,doctor);
   }
   if(path==='/api/patients'&&req.method==='GET')return json(200,state.patients);
   if(path==='/api/match'&&req.method==='GET')return json(200,matchPatients(url.searchParams.get('q')||'',state.patients));
   if(path==='/api/patients'&&req.method==='POST'){
    const b=await readBody(req);const name=str(b.name,120).trim(),bed=str(b.bed,20).trim();if(!name||!bed)fail('Name and bed are required.');
    const p={id:`FIC-${Date.now()}`,name,bed,gender:str(b.gender||'Not recorded',50),age:str(String(b.age||''),3)};state.patients.push(p);save();return json(201,p);
   }
   if(path==='/api/encounters'&&req.method==='GET')return json(200,state.encounters);
   if(path==='/api/voice-update-preview' && req.method==='POST'){
    const body = await readBody(req);
    const encounter = state.encounters.find(entry => entry.id === body.id);
    if (!encounter) fail('Encounter not found.',404);
    if (body.revision !== encounter.revision) fail('This encounter changed. Reload it before recording an update.',409);
    if (body.consent !== true) fail('Confirm consent to process this fictional audio.');
    const mimeType = String(body.mimeType || '').split(';')[0];
    const audio = body.audio;
    if (!audioTypes.has(mimeType) || typeof audio !== 'string' || audio.length > 4*1024*1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(audio)) fail('Invalid voice update recording.');
    const tasks = encounter.tasks.filter(task=>!task.deleted).map(({id,title,owner,due})=>({id,title,owner,due}));
    const uncertainties = encounter.uncertainties.map(({id,text})=>({id,text}));
    const text = str(JSON.stringify({note:body.note,tasks,uncertainties}),50000);
    return json(200,await analyze({audio,mimeType,text,correction:{voice:true,tasks,uncertainties}}));
   }
   if(path==='/api/correction-preview' && req.method==='POST'){
    const body = await readBody(req);
    const encounter = state.encounters.find(entry => entry.id === body.id);
    if (!encounter) fail('Encounter not found.',404);
    if (body.revision !== encounter.revision) fail('This encounter changed. Reload the saved version before applying corrections.',409);
    const corrections = encounter.uncertainties.flatMap(item => {
     const edit = Array.isArray(body.corrections) && body.corrections.find(candidate => candidate.id === item.id);
     if (!edit || edit.resolved !== true) return [];
     const resolution = str(edit.resolution,2000).trim();
     return resolution ? [{detail:item.text,sourceIds:item.sourceIds,resolution}] : [];
    });
    if (!corrections.length) fail('Confirm at least one written correction.');
    const sources = new Set(corrections.flatMap(item => item.sourceIds));
    const tasks = encounter.tasks.filter(task => !task.deleted && task.sourceIds.some(id => sources.has(id)));
    const input = {corrections, note:body.note, tasks:tasks.map(({id,title,owner,due,sourceIds})=>({id,title,owner,due,sourceIds})), transcript:encounter.transcript.filter(line => sources.has(line.id))};
    return json(200,await analyze({text:str(JSON.stringify(input),50000),correction:{tasks}}));
   }
   if(path==='/api/encounters'&&req.method==='POST'){
    const b=await readBody(req);if(b.consent!==true)fail('Consent to process is required.');
    let content;
    if(b.mode==='demo')content=validateContent(demo(b.language));
    else if(b.mode==='text'){str(b.text,50000);if(!b.text.trim())fail('Enter a transcript.');content=await analyze(b);}
    else if(b.mode==='audio'){
     b.mimeType=String(b.mimeType||'').split(';')[0];if(!audioTypes.has(b.mimeType))fail('Unsupported audio format. Use WAV, MP3, M4A, OGG, FLAC or WebM.');
     if(typeof b.audio!=='string'||!b.audio.length||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.audio))fail('Invalid audio payload.');
     if(Buffer.from(b.audio,'base64').length>12*1024*1024)fail('Audio limit is 12 MB.',413);
     content=await analyze(b);
    }else fail('Choose recording, upload, transcript or demo mode.');
    const e=newEncounter(content,b.mode);state.encounters.unshift(e);save();return json(201,e);
   }
   if(path.startsWith('/api/encounters/')&&req.method==='PATCH'){
    const patch=await readBody(req);
    const i=state.encounters.findIndex(e=>e.id===path.split('/').pop());if(i<0)fail('Encounter not found.',404);
    const updated=updateEncounter(state.encounters[i],patch,state.patients);state.encounters[i]=updated;save();return json(200,updated);
   }
   if(path.startsWith('/api/'))fail('API route not found.',404);
   if(req.method!=='GET'&&req.method!=='HEAD')fail('Method not allowed.',405);
   const publicRoot=resolve(root,'public');const target=resolve(publicRoot,'.'+decodeURIComponent(path==='/'?'/index.html':path));
   if(!target.startsWith(publicRoot+'/')&&!target.startsWith(publicRoot+'\\'))fail('Not found.',404);
   let body;try{body=readFileSync(target);}catch{fail('Not found.',404);}
   const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.wav':'audio/wav','.svg':'image/svg+xml'};
   res.writeHead(200,{'Content-Type':types[extname(target)]||'application/octet-stream','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:body);
  }catch(error){if(!res.headersSent)json(error.status||500,{error:error.status?error.message:'Server error. Please retry.'});else res.end();}
 });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const server=createApp();server.listen(Number(process.env.PORT)||4317,process.env.HOST||'127.0.0.1',()=>console.log('WardScribe ready at http://localhost:'+(process.env.PORT||4317)));
}
