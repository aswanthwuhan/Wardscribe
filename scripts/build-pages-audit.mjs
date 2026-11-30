import {readFile,writeFile,mkdir} from 'node:fs/promises';
await mkdir('docs/rounds',{recursive:true});
const write=(name,text)=>writeFile('docs/rounds/'+name,text);
const read=name=>readFile(name,'utf8');
const html=(await read('public/index.html'))
 .replaceAll('href="/?team=1"','href="./?team=1"').replaceAll('href="/"','href="./"')
 .replaceAll('href="/ehr.html"','href="./ehr.html"').replace('href="/style.css"','href="./style.css"')
 .replace('src="/app.js"','src="./app.js"').replace('src="/demo.wav"','src="../audio/fictional-demo.wav"')
 .replace('<div id="message"', '<section class="card"><a href="../">Back to recordings</a><p><strong>Fictional audit workspace.</strong> Changes are saved in this browser, including across tabs. For fresh processing, use a test key. Consented input is sent directly to Gemini.</p><label for="audit-key">Gemini API key for optional live processing</label> <input id="audit-key" type="password" autocomplete="off"><button id="clear-audit" class="button secondary" type="button">Reset saved demo edits</button></section><div id="message"')
 .replace(/<section class="demo-banner">.*?<\/section>/s,'');
await write('index.html',html.replace(/^[ \t]+$/gm,''));
const app=(await read('public/app.js')).replace("import {requestMicrophone,discardCapture}","import {auditFetch as fetch} from './audit-api.js';\nimport {requestMicrophone,discardCapture}")
 .replace("$(id).disabled = busy", "{ const button = $(id); if (button) button.disabled = busy; }")
 .replace("const retained = sessionAudio.get(encounter.id);", "if (encounter.mode === 'saved-audio' && /^demo-[12]$/.test(encounter.id)) transcript.append(el('audio',{controls:'',preload:'none',src:'../audio/'+encounter.id+'.mp4','aria-label':'Saved demo recording'})); const retained = sessionAudio.get(encounter.id);")
 .replaceAll("'/?encounter='","'./?encounter='").replace("$('run-demo').addEventListener","$('run-demo')?.addEventListener");
await write('app.js',app);
await write('domain.js',(await read('lib/domain.js')).replace("import {randomUUID} from 'node:crypto';","const randomUUID = () => crypto.randomUUID();").replace("Buffer.from(data, 'base64').length","atob(data).length"));
await write('gemini.js',(await read('lib/gemini.js')).replace("process.env.GEMINI_MODEL||'gemini-2.5-flash'","'gemini-3.5-flash-lite'").replace('process.env.GEMINI_API_KEY',"document.getElementById('audit-key')?.value.trim()").replace('Number(process.env.GEMINI_TIMEOUT_MS)||180000','180000'));
for(const f of ['recording.js','style.css']) await write(f,await read('public/'+f));
await write('ehr.html',(await read('public/ehr.html')).replace('href="/"','href="./"').replace('src="/ehr.js"','src="./ehr.js"'));
await write('ehr.js',"import {auditFetch as fetch} from './audit-api.js';\n"+await read('public/ehr.js'));
