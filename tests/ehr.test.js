import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareMapping as mockMapping} from '../public/ehr.js';
import {prepareMapping as extensionMapping} from '../extension/mapping.js';

for (const [name,map] of [['mock',mockMapping],['extension',extensionMapping]]) {
 test(`${name} refuses drafts and another patient's note`,()=>{
  const encounter={id:'E1',patientId:'FIC-001',reviewed:false,note:{}};
  assert.throws(()=>map(encounter,'FIC-001'),/reviewed/i);
  encounter.reviewed=true;
  assert.throws(()=>map(encounter,'FIC-002'),/patient/i);
  assert.throws(()=>map(encounter,''),/patient/i);
 });
 test(`${name} maps reviewed note fields and rejects incomplete notes`,()=>{
  const keys=['history','examination','medicines','allergies','suspectedADR','assessment','prescriptions','plan'];
  const note=Object.fromEntries(keys.map(key=>[key,`Fictional ${key}`]));
  const mapped=map({patientId:'FIC-001',reviewed:true,note},'FIC-001');
  assert.deepEqual(mapped,note);
  delete note.allergies;
  assert.throws(()=>map({patientId:'FIC-001',reviewed:true,note},'FIC-001'),/incomplete/i);
 });
}
