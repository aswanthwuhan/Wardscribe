import {test} from 'node:test';
import assert from 'node:assert/strict';
import {requestMicrophone,discardCapture} from '../public/recording.js';

test('recorder initialization failure releases microphone tracks',async()=>{
 const {createAudioRecorder}=await import('../public/recording.js');
 let stopped=false;
 class BrokenRecorder {static isTypeSupported(){return true;} constructor(){throw new Error('unsupported recorder');}}
 assert.throws(()=>createAudioRecorder({getTracks:()=>[{stop(){stopped=true;}}]},BrokenRecorder),/unsupported recorder/);
 assert.equal(stopped,true);
});

test('pending microphone prompt times out and releases a late stream',async()=>{
 let accept;let stopped=false;const pending=new Promise(r=>{accept=r;});
 await assert.rejects(()=>requestMicrophone(()=>pending,10),/Microphone permission/);
 accept({getTracks:()=>[{stop:()=>{stopped=true;}}]});await new Promise(r=>setTimeout(r,0));assert.equal(stopped,true);
});
test('available microphone returns its stream',async()=>{
 const stream={getTracks:()=>[]};assert.equal(await requestMicrophone(async()=>stream,100),stream);
});
test('patient transition discards old audio and detaches late recording callback',()=>{
 let stopped=false;let callbackDetached=false;
 const state={audio:new Blob(['old patient']),mimeType:'audio/wav',recorder:{state:'recording',onstop:()=>{},stop(){callbackDetached=this.onstop===null;}},stream:{getTracks:()=>[{stop:()=>{stopped=true;}}]}};
 discardCapture(state);assert.equal(state.audio,null);assert.equal(state.recorder,null);assert.equal(state.stream,null);assert.equal(stopped,true);assert.equal(callbackDetached,true);
});
