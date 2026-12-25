const assert=require('node:assert/strict'),http=require('node:http'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const f=process.argv[2],html=fs.readFileSync(f,'utf8'),dir=path.dirname(f);
let state,tokenChecks=0,chatCalls=0,seen=[],phase='repeat',disk=new Map();
const old='The lamp casts a dull amber glow across the silent stone entrance. Ancient symbols line the weathered walls, and the polished brass locks are covered in dust. Mira carefully examines every corner before returning to the doorway. Beyond it she can see an unmoving iron gate standing in shadow.';
function sse(res,text,reason='stop'){res.writeHead(200,{'content-type':'text/event-stream; charset=utf-8'});for(const token of text.match(/\S+\s*/g))res.write('data: '+JSON.stringify({choices:[{delta:{content:token}}]})+'\n\n');res.end('data: '+JSON.stringify({choices:[{delta:{},finish_reason:reason}]})+'\n\ndata: [DONE]\n\n');}
const server=http.createServer((req,res)=>{let data='';req.on('data',d=>data+=d);req.on('end',()=>{try{const p=JSON.parse(data);
if(req.url==='/api/extra/tokencount'){tokenChecks++;res.setHeader('content-type','application/json');return res.end(JSON.stringify({value:Math.ceil(p.prompt.length/3)}))}
assert.equal(req.url,'/v1/chat/completions');chatCalls++;seen.push(p);const text=p.messages[0].content;
assert(text.includes('Open the gate using the brass key.'));
assert(!text.includes('PRIVATE SECRET'));
if(phase==='repeat') {phase='new';return sse(res,old)}
if(phase==='new'){assert(text.includes('Avoid this problem:'));assert(text.length<2000);return sse(res,'The brass key turns. The iron gate swings inward, revealing a staircase.');}
if(phase==='bad')return sse(res,old);sse(res,'The gate opens and a staircase is visible.');
}catch(e){res.writeHead(500);res.end(String(e))}})});
function method(name){const i=html.indexOf('            '+name),j=html.indexOf('\n            },',i)+14;assert(i>=0&&j>i);return html.slice(i,j);}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const ctx=vm.createContext({console,fetch,URL,TextDecoder,AbortController,DOMException,setTimeout,clearTimeout,window:{EllipsisNative:{}},StateManager:{getState:()=>state,data:{globalSettings:{mobilePerformance:'fast',readerMaxTokens:1024}},getLibrary:()=>({active_narrative_id:'play-1'})},ReactiveStore:{get state(){return state},getActiveLocationCharacters:()=>[],getCharacter:id=>state.characters.find(c=>c.id===id)},UTILITY:{stripCacheBreaks:x=>x,sanitizeModelResponse:x=>x,extractThinking:x=>({content:x,thinking:''})},DBService:{getAllStories:async()=>[],saveStory:async()=>true,deleteStory:async()=>true,saveNarrative:async()=>true,deleteNarrative:async()=>true,clearStore:async()=>true},AndroidFree:{async call(a,p){const key=p.storyId+':'+p.narrativeId;if(a==='storyMemoryWrite'){disk.set(key,p.data);return ''}if(a==='storyMemoryRead')return disk.get(key)||'';return ''}}});
 vm.runInContext(['generation-options.js','mobile-edition.js','reader-flow.js','mobile-agents.js','story-memory.js'].map(x=>fs.readFileSync(path.join(dir,x),'utf8')).join('\n')+'\nglobalThis.R=ReaderFlow;globalThis.SM=StoryMemory;StoryMemory.install();',ctx);
 vm.runInContext('UTILITY.resolveSamplerConfig=({'+method('resolveSamplerConfig(')+'}).resolveSamplerConfig;globalThis.APIService={'+method('async callKoboldCPP(')+',ensureKoboldBackendReady:async()=>{},async callAI(p,j,signal,silent,o={}){if(!o.mobileSerialized)return MobileAgents.dispatch(this,p,j,signal,silent,o);return this.callKoboldCPP(p,signal,j,o);}};',ctx);
 const player={id:'u',name:'Player',is_user:true},actor={id:'m',name:'Mira',description:'A guide'};
 state={id:'story-1',narrativeId:'play-1',apiProvider:'koboldcpp',koboldcpp_url:'http://127.0.0.1:'+server.address().port,koboldcpp_context_size:4096,characters:[player,actor],responseLength:'long',responseStyle:'prose',enableResponseOptions:true,enableStats:true,enableJournal:true,swarmMode:true,chat_history:[{type:'chat',character_id:'m',id:'intro',content:old},{type:'dm',character_id:'m',id:'dm',exclusive_to_char_id:'m',content:'PRIVATE SECRET'},{type:'chat',character_id:'u',id:'action',content:'Open the gate using the brass key.'}]};
 const comp={charToAct:actor,system_prompt:'Continue the adventure.',characters:'Player and Mira.',stats_context:'Health 100',event_master_prompt:'A clock stops.',location_context:'Gate'};
 const meta=ctx.SM.meta(comp,state,state.chat_history),prompt=ctx.SM.attach({text:'',images:[]},meta);
 const result=await ctx.R.completeTurn(prompt,state,new AbortController().signal);
 assert.equal(tokenChecks,1);assert.equal(chatCalls,2);assert(result.text.includes('staircase'));assert(!result.text.includes('dull amber'));assert.equal(seen[0].max_tokens,ctx.R.storyBudget(state));assert(seen[1].max_tokens<=224);
 const record=JSON.parse(disk.get('story-1:play-1'));assert.equal(record.messageCount,2);assert(!JSON.stringify(record).includes('PRIVATE SECRET'));
 assert(!JSON.stringify(record).includes('staircase'));assert(state.chat_history.length===3);
 phase='bad';await assert.rejects(ctx.R.completeTurn(prompt,state,new AbortController().signal),e=>e.name==='StoryDraftNeedsReview'&&e.draft.includes('dull amber'));assert.equal(state.chat_history.length,3);
 ctx.R.approvedDraft={stamp:ctx.R.reviewStamp(state),actorId:'m',text:'The gate opens.'};const approved=await ctx.R.completeTurn(prompt,state,new AbortController().signal);assert.equal(approved.text,'The gate opens.');assert.equal(chatCalls,4);
 console.log('PASS: memory integration with real HTTP/SSE parser: tokenizer request, action retained, private DM excluded, repeated paragraph retried once, new result returned, draft not saved.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
