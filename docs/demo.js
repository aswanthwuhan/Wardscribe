import {setupProvider} from './provider.js';
const byId=id=>document.getElementById(id);
const getProvider=setupProvider({keyId:'key',modelId:'model',statusId:'provider-status',checkId:'check-key',clearId:'clear',showId:'show-key'});
const frame=byId('dashboard');
let pending;
window.addEventListener('message',event=>{
 if(event.origin!==location.origin || event.source!==frame.contentWindow || event.data?.type!=='wardscribe-ready' || !pending) return;
 frame.contentWindow.postMessage({type:'wardscribe-config',...pending},location.origin);
 pending=null;byId('key').value='';byId('key').type='password';
});
byId('open-dashboard').onclick=()=>{
 try {
  pending=byId('key').value.trim()?getProvider():{key:'',model:byId('model').value.trim()};
  frame.src='./rounds/?v=20261130-patient-first';frame.hidden=false;byId('welcome').hidden=true;
  document.body.classList.add('dashboard-open');document.title='WardScribe · Main dashboard';
 } catch(error) {byId('status').textContent=error.message;}
};
