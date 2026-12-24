const assert=require('node:assert/strict'),http=require('node:http'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const f=process.argv[2],html=fs.readFileSync(f,'utf8'),dir=path.dirname(f);
let state,lastPayload,mode='stop',calls=0;
const server=http.createServer((req,res)=>{
 let data='';req.on('data',d=>data+=d);req.on('end',()=>{
  try{assert.equal(req.url,'/v1/chat/completions');lastPayload=JSON.parse(data);calls++;const content=lastPayload.messages[0].content;
  const repair=typeof content==='string'&&content.includes('Complete an interrupted original story passage.');
  const text=repair?'the door.':mode==='length'?'Mira opened her eyes. She stared at':'The lantern glowed. Mira waited by the door.';
  res.writeHead(200,{'content-type':'text/event-stream; charset=utf-8'});
  for(const token of text.match(/\S+\s*/g))res.write('data: '+JSON.stringify({choices:[{delta:{content:token}}]})+'\n\n');
  res.end('data: '+JSON.stringify({choices:[{delta:{},finish_reason:repair?'stop':mode}]})+'\n\ndata: [DONE]\n\n');
  }catch(e){res.writeHead(500);res.end(String(e));}
 });
});
function method(name){const i=html.indexOf('            '+name),j=html.indexOf('\n            },',i)+14;assert(i>=0&&j>i);return html.slice(i,j);}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const ctx=vm.createContext({console,fetch,TextDecoder,AbortController,DOMException,setTimeout,clearTimeout,StateManager:{getState:()=>state,data:{globalSettings:{mobilePerformance:'fast',readerMaxTokens:1024}},getLibrary:()=>({active_narrative_id:'x'})},ReactiveStore:{get state(){return state},getActiveLocationCharacters:()=>[]},UTILITY:{stripCacheBreaks:x=>x,sanitizeModelResponse:x=>x,extractThinking:x=>({content:x,thinking:''})}});
 vm.runInContext(['generation-options.js','mobile-edition.js','reader-flow.js','mobile-agents.js'].map(x=>fs.readFileSync(path.join(dir,x),'utf8')).join('\n')+'\nglobalThis.R=ReaderFlow;globalThis.G=GenerationOptions;',ctx);
 vm.runInContext('UTILITY.resolveSamplerConfig=({'+method('resolveSamplerConfig(')+'}).resolveSamplerConfig;globalThis.APIService={'+method('async callKoboldCPP(')+',ensureKoboldBackendReady:async()=>{},async callAI(p,j,signal,silent,o={}){if(!o.mobileSerialized)return MobileAgents.dispatch(this,p,j,signal,silent,o);return this.callKoboldCPP(p,signal,j,o);}};',ctx);
 let n=0;for(const profile of ['fast','balanced','full'])for(const responseLength of ['normal','short','medium','long','novel'])for(const responseStyle of ['normal','prose','roleplay']){
  ctx.StateManager.data.globalSettings.mobilePerformance=profile;state={apiProvider:'koboldcpp',narrativeId:'x',koboldcpp_url:'http://127.0.0.1:'+server.address().port,koboldcpp_context_size:4096,characters:[{name:'Mira'}],responseLength,responseStyle,enableResponseOptions:true,enableStats:true,enableJournal:true,swarmMode:true};
  const result=await ctx.R.completeTurn('Test story scene.',state,new AbortController().signal);
  assert(result.text.includes('lantern glowed'));assert.equal(lastPayload.max_tokens,ctx.R.storyBudget(state));assert(lastPayload.messages[0].content.includes(ctx.G.styleRule(state)));assert(lastPayload.messages[0].content.includes(ctx.G.lengthRule(state)));n++;
 }
 mode='length';state.responseLength='long';const end=await ctx.R.completeTurn('Test story scene.',state,null);assert(end.repaired);assert(ctx.R.complete(end.text));assert(end.text.includes('the door.'));
 console.log('PASS: '+n+' HTTP/SSE streaming cases through the real KoboldCPP payload and response parser; length/style token budgets correct; truncated story repaired via a second HTTP call. Mock endpoint, not actual inference. '+calls+' HTTP calls.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
