const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),path=require('path');
const files=path.resolve(__dirname,'../app/src/main/assets');
const events=[], requests=[];
const native={postMessage(value){ const m=JSON.parse(value); events.push(m); if(m.action==='kobold') {
  setImmediate(()=>{
    this.onmessage({data:JSON.stringify({event:'koboldHeaders',id:m.id,status:200,contentType:'application/json'})});
    this.onmessage({data:JSON.stringify({event:'koboldChunk',id:m.id,data:Buffer.from('{"ok":true}').toString('base64')})});
    this.onmessage({data:JSON.stringify({event:'koboldEnd',id:m.id})});
  });
}}};
class Anchor { click(){} }
const win={fetch:async(url,init)=>{requests.push([String(url),init]);return new Response('OK');},
 location:{href:'https://appassets.androidplatform.net/assets/index.html'},EllipsisNative:native,dispatchEvent(){}};
const context=vm.createContext({window:win, URL, Request,Response,Headers,ReadableStream,AbortController,DOMException,Uint8Array,HTMLAnchorElement:Anchor,document:{addEventListener(){}},
  btoa,atob,alert(){},navigator:{},CustomEvent:class{},console,Blob,Set,Map,JSON,Date});
vm.runInContext(fs.readFileSync(path.join(files,'android-free.js'),'utf8'),context);
(async()=>{
 const api='https://openrouter.ai/api/v1/chat/completions';
 for(const model of ['openrouter/free','openai/gpt-oss-120b:free','openai/gpt-oss-20b:free']){
  await win.fetch(api,{method:'POST',body:JSON.stringify({model,messages:[]})});
 }
 for(const body of [{model:'openai/gpt-4o'},{model:'openrouter/free',models:['openai/gpt-4o']},
 {model:'openrouter/free',modalities:['image']},{model:'openrouter/free',plugins:[{id:'web'}]},
 {model:'openrouter/free',tools:[{type:'function'}]}]){
  await assert.rejects(win.fetch(api,{method:'POST',body:JSON.stringify(body)}),/permitted free/);
 }
 await assert.rejects(win.fetch('https://nano-gpt.com/api/v1/audio/speech',{method:'POST'}),/disabled/);
 await assert.rejects(win.fetch('http://192.168.1.2:5001/v1/models'),/Only HTTPS/);
 await assert.rejects(win.fetch('https://image.pollinations.ai/prompt/test?key=paid'),/Classic/);
 await win.fetch('https://image.pollinations.ai/prompt/test?width=256&height=256');
 const local=await win.fetch('http://127.0.0.1:5001/v1/models');
 assert.equal((await local.json()).ok,true);
 assert.equal(events.at(-1).action,'kobold');
 await assert.rejects(win.fetch('http://127.0.0.1:5001/admin'),/local KoboldCPP/);
 const sanitized=win.AndroidFree.sanitizeBackup({openRouterKey:'secret',nested:{geminiApiKey:'secret',name:'story'}});
 assert.equal(sanitized.openRouterKey,'');assert.equal(sanitized.nested.geminiApiKey,'');assert.equal(sanitized.nested.name,'story');
 console.log('PASS: free model allowlist, paid fallback blocking, Pollinations, local streamed response, endpoint restrictions and credential scrubbing');
})().catch(e=>{console.error(e);process.exit(1)});
