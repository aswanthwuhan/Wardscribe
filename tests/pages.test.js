import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

test('setup has no audio upload and hands key only to its same-origin dashboard',async()=>{
 const html=await readFile(new URL('../docs/index.html',import.meta.url),'utf8');
 assert.doesNotMatch(html,/type="file"/);
 const source=await readFile(new URL('../docs/demo.js',import.meta.url),'utf8');
 const messages=[];
 const frame={contentWindow:{postMessage:(body,origin)=>messages.push({body,origin})}};
 const elements={key:{value:'fictional-key'},model:{value:'audio-test'},dashboard:frame,welcome:{hidden:false},'open-dashboard':{},status:{}};
 let receive;
 const window={addEventListener:(_,handler)=>{receive=handler;}};
 vm.runInNewContext(source.replace(/^import .*;\r?\n/,''),{window,location:{origin:'https://example.test'},document:{getElementById:id=>elements[id],body:{classList:{add(){}}}},setupProvider:()=>()=>({key:elements.key.value,model:elements.model.value})});
 elements['open-dashboard'].onclick();
 assert.equal(elements.welcome.hidden,true);
 receive({origin:'https://attacker.test',source:frame.contentWindow,data:{type:'wardscribe-ready'}});
 receive({origin:'https://example.test',source:{},data:{type:'wardscribe-ready'}});
 assert.equal(messages.length,0);
 receive({origin:'https://example.test',source:frame.contentWindow,data:{type:'wardscribe-ready'}});
 assert.equal(messages[0].origin,'https://example.test');
 assert.equal(messages[0].body.key,'fictional-key');
 assert.equal(elements.key.value,'');
 receive({origin:'https://example.test',source:frame.contentWindow,data:{type:'wardscribe-ready'}});
 assert.equal(messages.length,1);
});

test('built dashboard uses the static API and requires patient confirmation before capture',async()=>{
 const app=await readFile(new URL('../docs/rounds/app.js',import.meta.url),'utf8');
 const html=await readFile(new URL('../docs/rounds/index.html',import.meta.url),'utf8');
 assert.match(app,/import \{auditFetch as fetch\}/);
 assert.match(html,/<fieldset id="capture-inputs" disabled>/);
 assert.match(app,/if\(mode!=='demo' && !state.confirmedPatient\) throw/);
});

test('mock EHR can load the shared static API without provider settings controls',async()=>{
 const saved={document:globalThis.document,window:globalThis.window,location:globalThis.location,localStorage:globalThis.localStorage};
 try {
  globalThis.document={getElementById:()=>null};
  const window={addEventListener(){}};window.parent=window;globalThis.window=window;
  globalThis.location={href:'https://example.test/rounds/ehr.html',origin:'https://example.test'};
  globalThis.localStorage={getItem:()=>null};
  const {auditFetch}=await import('../docs/rounds/audit-api.js');
  const response=await auditFetch('/api/patients');
  assert.equal(response.status,200); assert.equal((await response.json()).length,2);
 } finally {for(const [key,value] of Object.entries(saved)) {if(value===undefined) delete globalThis[key];else globalThis[key]=value;}}
});

test('connection check discovers accessible models without putting credentials in URLs', async () => {
  const {listModels} = await import('../docs/provider.js');
  const calls = [];
  const models = await listModels(' fictional-key ', async (url, options) => {
    calls.push({url, options});
    return Response.json({models:[{name:'models/audio-test',supportedGenerationMethods:['generateContent']},{name:'models/embed',supportedGenerationMethods:['embedContent']} ]});
  });
  assert.deepEqual(models, ['audio-test']);
  assert.equal(calls[0].options.headers['x-goog-api-key'], 'fictional-key');
  assert.ok(!calls[0].url.includes('fictional-key'));
});

test('connection check follows pagination and gives safe actionable errors', async () => {
  const {listModels} = await import('../docs/provider.js');
  let count=0;
  const models=await listModels('test-key',async()=>Response.json(++count===1 ? {models:[],nextPageToken:'next'} : {models:[{name:'models/audio-test',supportedGenerationMethods:['generateContent']}]}));
  assert.equal(count,2); assert.deepEqual(models,['audio-test']);
  await assert.rejects(()=>listModels('test-key',async()=>new Response('secret response',{status:403})),/key.*restrictions/i);
});

test('audio MIME accepts recordings with missing browser metadata and rejects arbitrary files', async () => {
  const {audioMime} = await import('../public/recording.js');
  assert.equal(audioMime({type:'',name:'fictional.M4A'}),'audio/mp4');
  assert.equal(audioMime({type:'video/mp4',name:'fictional.mp4'}),'audio/mp4');
  assert.throws(()=>audioMime({type:'text/plain',name:'notes.txt'}),/supported audio/i);
});

