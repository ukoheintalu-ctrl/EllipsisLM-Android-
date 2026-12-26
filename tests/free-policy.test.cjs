const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),path=require('path');
const files=path.resolve(__dirname,'../app/src/main/assets');
const events=[], requests=[]; let modelId="koboldcpp/qwen2.5-3b-instruct-q4_k_m", multi=false;
const native={postMessage(value){ const m=JSON.parse(value); events.push(m); if(m.action==='kobold') {
  if(m.path==='/api/v1/config/max_context_length'){setImmediate(()=>this.onmessage({data:JSON.stringify({id:m.id,ok:false,detail:'Rejected metadata'})}));return;}
  if(m.path==='/v1/chat/completions')return;
  setImmediate(()=>{
    this.onmessage({data:JSON.stringify({event:'koboldHeaders',id:m.id,status:200,contentType:'application/json'})});
    this.onmessage({data:JSON.stringify({event:'koboldChunk',id:m.id,data:Buffer.from(JSON.stringify(m.path==='/v1/models'?{ok:true,data:multi?[{id:modelId},{id:'unknown'}]:[{id:modelId}]}:{ok:true})).toString('base64')})});
    this.onmessage({data:JSON.stringify({event:'koboldEnd',id:m.id})});
  });
}else if(m.action==='koboldAbort'){setImmediate(()=>this.onmessage({data:JSON.stringify({id:m.id,ok:true,detail:''})}));}}};
class Anchor { click(){} }
const win={fetch:async(url,init)=>{requests.push([String(url),init]);if(String(url).endsWith('/api/v1/models'))return Response.json({data:[{id:'test/free:free',pricing:{prompt:'0',completion:'0',request:'0'}},{id:'test/paid:free',pricing:{prompt:'0',completion:'0.01'}},{id:'test/missing:free',pricing:{prompt:'0'}},{id:'test/no-suffix',pricing:{prompt:'0',completion:'0'}}]});return new Response('OK');},
 location:{href:'https://appassets.androidplatform.net/assets/index.html'},EllipsisNative:native,dispatchEvent(){}};
const context=vm.createContext({window:win, URL, Request,Response,Headers,ReadableStream,AbortController,DOMException,Uint8Array,HTMLAnchorElement:Anchor,document:{addEventListener(){}},
  btoa,atob,setTimeout,clearTimeout,alert(){},navigator:{},CustomEvent:class{},console,Blob,Set,Map,JSON,Date});
vm.runInContext(fs.readFileSync(path.join(files,'android-free.js'),'utf8'),context);
(async()=>{
 const api='https://openrouter.ai/api/v1/chat/completions';
 await assert.rejects(win.fetch(api,{method:'POST',body:JSON.stringify({model:'test/free:free'})}),/permitted free/);
 const catalog=await win.EllipsisFreeModels.freeCatalog();
 assert.deepEqual(Array.from(catalog),['test/free:free']);
 await win.fetch(api,{method:'POST',body:JSON.stringify({model:'test/free:free',provider:{allow_fallbacks:false,max_price:{prompt:0,completion:0}}})});
 await assert.rejects(win.fetch(api,{method:'POST',body:JSON.stringify({model:'test/paid:free'})}),/permitted free/);
 await assert.rejects(win.fetch(api,{method:'POST',body:JSON.stringify({model:'test/free:free',provider:{max_price:{prompt:1}}})}),/permitted free/);
 await assert.rejects(win.fetch('https://openrouter.ai:8443/api/v1/models'),/Unapproved/);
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
 const meta=await win.fetch('http://127.0.0.1:5001/api/extra/true_max_context_length');assert((await meta.json()).ok);assert.equal(events.at(-1).path,'/api/extra/true_max_context_length');
 await assert.rejects(win.fetch('http://127.0.0.1:5001/api/v1/config/max_context_length'),/Rejected metadata/);
 await assert.rejects(win.fetch('http://127.0.0.1:5001/api/extra/true_max_context_length',{method:'POST'}),/local KoboldCPP/);
 const endpoint='http://127.0.0.1:5001/v1/chat/completions',body=JSON.stringify({model:'koboldcpp/gemma-3-1b-it-Q4_K_M',messages:[{role:'user',content:'Fixture'}]});
 for(const id of ['koboldcpp/gemma-3-1b-it-Q4_K_M','koboldcpp/unknown','koboldcpp/qwen2.5-3b-instruct-q4_k_m-1b','koboldcpp/qwen3-4b-instruct-2507-q4_k_m-1b','koboldcpp/l3-8b-stheno-v3.2-q4_k_m-modified']){
   modelId=id;const before=events.filter(e=>e.path==='/v1/chat/completions').length;
   await assert.rejects(win.fetch(endpoint,{method:'POST',body}),e=>e.name==='LocalModelRequired');
   assert.equal(events.filter(e=>e.path==='/v1/chat/completions').length,before);
 }
 const profiles=[['fast','koboldcpp/qwen2.5-3b-instruct-q4_k_m'],['balanced','koboldcpp/Qwen3-4B-Instruct-2507-Q4_K_M.gguf'],['storytelling','koboldcpp/L3-8B-Stheno-v3.2-Q4_K_M']];
 for(const [key,id] of profiles){
   modelId=id;assert.equal(win.AndroidFree.localModelProfile(id).key,key);assert.equal(await win.AndroidFree.verifyLocalModel(),id);
   let count=events.filter(e=>e.path==='/v1/chat/completions').length;
   const ctrl=new AbortController(),pending=win.fetch(endpoint,{method:'POST',body,signal:ctrl.signal});
   for(let i=0;i<100&&events.filter(e=>e.path==='/v1/chat/completions').length===count;i++)await new Promise(r=>setTimeout(r,5));
   assert.equal(JSON.parse(events.filter(e=>e.path==='/v1/chat/completions').at(-1).body).model,id);
   ctrl.abort();await assert.rejects(pending,e=>e.name==='AbortError');assert(events.some(e=>e.action==='koboldAbort'));
 }
 multi=true;await assert.rejects(win.fetch(endpoint,{method:'POST',body}),e=>e.name==='LocalModelRequired');multi=false;
 // A changed server after a successful 3B probe is not cached or trusted.
 modelId='koboldcpp/gemma-3-1b-it-Q4_K_M';await assert.rejects(win.fetch(endpoint,{method:'POST',body}),e=>e.name==='LocalModelRequired');

 await assert.rejects(win.fetch('http://127.0.0.1:5001/admin'),/local KoboldCPP/);
 const sanitized=win.AndroidFree.sanitizeBackup({openRouterKey:'secret',nested:{geminiApiKey:'secret',name:'story'}});
 assert.equal(sanitized.openRouterKey,'');assert.equal(sanitized.nested.geminiApiKey,'');assert.equal(sanitized.nested.name,'story');
 console.log('PASS: free model allowlist, paid fallback blocking, Pollinations, local streamed response, endpoint restrictions and credential scrubbing');
})().catch(e=>{console.error(e);process.exit(1)});
