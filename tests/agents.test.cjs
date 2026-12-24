const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const file=process.argv[2];const html=fs.readFileSync(file,'utf8'),dir=path.dirname(file);
const source=fs.readFileSync(path.join(dir,'mobile-agents.js'),'utf8');
const mobile=fs.readFileSync(path.join(dir,'mobile-edition.js'),'utf8');
let state, calls=[],updates=[],stats=[],move=[];
const ctx=vm.createContext({console:{log(){},warn(){},error(){}},setTimeout,clearTimeout,AbortController,DOMException,StateManager:{getState:()=>state,data:{globalSettings:{mobilePerformance:'fast'}}},ReactiveStore:{get state(){return state},getCharacter:id=>state.characters.find(c=>c.id===id),forceSave(){}},UTILITY:{stripThinking:x=>x,extractStructuredHeadings(){return {Emotion:'happy',Location:'Harbor',Stats:'Mira|Health|-5',Inventory:'Key|1',Quests:'start|Search|Find key',Relationships:'Mira|Trust|2'}},parseStatLine:()=>({charName:'Mira',name:'Health',delta:-5}),parseInventoryLine:()=>({name:'Key',delta:1}),parseQuestLine:()=>({title:'Search'}),parseRelationshipLine:()=>({charName:'Mira',changeVal:2})},APIService:{async callAI(p){calls.push(p);return 'mock'}},WorldController:{moveToLocation(...a){move.push(a)}},InventoryController:{applyJournalChanges(...a){updates.push(a)}}});
vm.runInContext(fs.readFileSync(path.join(dir,'generation-options.js'),'utf8')+'\n'+source+'\n'+mobile+'\nglobalThis.A=MobileAgents;globalThis.M=MobileEdition;',ctx);
const A=ctx.A,M=ctx.M;
function method(name){const start=html.indexOf('            '+name),end=html.indexOf('\n            },',start)+14;assert(start>=0&&end>start);return html.slice(start,end);}
vm.runInContext('globalThis.C={'+method('async analyzeTurn(')+','+method('applyAnalysisResults(')+',applyStatChanges(id,changes){globalThis.recordStat(id,changes)}}',ctx);
// Method extraction includes the trailing comma already; normalize consecutive commas before eval if needed.
ctx.recordStat=(...a)=>stats.push(a);
const C=ctx.C;
function make(i){
 const keys=['enableAnalysis','enableStats','enableJournal','enableAutoStaticKnowledge','enableLivingPersona','enableResponseOptions','enableTextMode','swarmMode'];
 return {apiProvider:'koboldcpp',narrativeId:'n',characters:[{id:'m',name:'Mira',extra_portraits:[{emotion:'happy'}]}],character_stats:{m:[{name:'Health',value:100}]},gameState:{resources:[{name:'Key',value:1}],journal:[{title:'Search',status:'active'}]},worldMap:{grid:[{name:'Harbor',coords:{x:1,y:0}},{name:'Inn',coords:{x:0,y:0}}],currentLocation:{x:0,y:0}},chat_history:[],...Object.fromEntries(keys.map((k,b)=>[k,!!(i&(1<<b))]))};
}
(async()=>{
 for(const profile of ['fast','balanced','full']){
 ctx.StateManager.data.globalSettings.mobilePerformance=profile;
 for(let i=0;i<256;i++){
  state=make(i);calls=[];updates=[];stats=[];
  const flags=A.flags(state);
  const a=await C.analyzeTurn('Mira found a key.','m');
  assert.equal(calls.length,flags.analysis||flags.stats||flags.journal?1:0);
  if(a){
   assert.equal(calls[0].includes('### Emotion'),flags.analysis);
   assert.equal(calls[0].includes('### Stats'),flags.stats);
   assert.equal(calls[0].includes('### Inventory'),flags.journal);
   assert.equal(a.stat_changes.length,flags.stats?1:0);
   assert.equal(a.inventory_changes.length,flags.journal?1:0);
   if(!flags.analysis)assert.equal(a.emotion,null);
   // Test application independently from the extractor.
   C.applyAnalysisResults('m',{...a,locationName:null});
   assert.equal(stats.length,flags.stats?1:0);
   assert.equal(updates.length,flags.journal?1:0);
  }
  assert.equal(A.enabled(state,'choices'),flags.choices);
  assert.equal(A.enabled(state,'director'),flags.director);
  assert.equal(A.enabled(state,'text'),flags.text);
  assert.equal(A.enabled(state,'persona'),flags.persona);
  assert.equal(!!A.journalContext(state),flags.journal);
 }
 }
 state=make(255);ctx.StateManager.data.globalSettings.mobilePerformance='fast';
 state.chat_history=[{type:'chat',isHidden:true,character_id:'m',content:'EXAMPLE UNIQUE'},{type:'dm',exclusive_to_char_id:'m',content:'PRIVATE ONLY'},{type:'chat',character_id:'m',content:'The key glows.'}];
 const compact=M.compactPrompt({history:[state.chat_history[2]],system_prompt:'Story engine',characters:'Mira',charToAct:state.characters[0],stats_context:'Health: 100'},s=>s,state).text;
 assert(compact.includes('EXAMPLE UNIQUE'));assert(compact.includes('Inventory: Key: 1'));assert(compact.includes('Health: 100'));assert(!compact.includes('PRIVATE ONLY'));
 assert.equal(A.publicMessages(state.chat_history).length,1);
 assert(A.defaultToggle({},'default_enableAnalysis'));assert(!A.defaultToggle({},'default_enableStats'));assert(!A.defaultToggle({default_enableAnalysis:false},'default_enableAnalysis'));
 let active=0,peak=0,order=[];
 let release;const gate=new Promise(r=>release=r);
 const api={async callAI(p,_j,_s,_silent,opts){assert.equal(opts.mobileSerialized,true);active++;peak=Math.max(active,peak);order.push(p);if(p==='first')await gate;active--;return p;}};
 const first=A.dispatch(api,'first',false,null,true,{mobileAgent:'knowledge'});
 await new Promise(r=>setTimeout(r,5));
 const later=A.dispatch(api,'later',false,null,true,{mobileAgent:'journal'});
 const disabled=A.dispatch(api,'disabled',false,null,true,{mobileAgent:'persona'}).catch(e=>e.name);
 const choice=A.dispatch(api,'choice',false,null,true,{mobileAgent:'choices'});
 const story=A.dispatch(api,'story',false,null,false,{});
 state.enableLivingPersona=false;release();
 assert.deepEqual(await Promise.all([first,later,disabled,choice,story]),['first','later','AbortError','choice','story']);
 assert.equal(peak,1);assert.deepEqual(order,['first','story','choice','later','first']);
 assert(!html.includes('state.swarmMode && !MobileEdition.isFast(state)'));
 assert(!html.includes('state.enableLivingPersona && !MobileEdition.isFast(state)'));
 assert(html.includes('if(key===\'enableTextMode\'&&!state[key]&&TextModeController.isActive())'));
 assert(html.includes('default_enableTextMode'));
 assert(html.includes('mobile-agents.js'));
 console.log('PASS: 768 agent-toggle combinations across all 3 profiles; independent analysis/stats/journal, prompt/example/DM privacy, defaults, serialized priority/cancellation.');
})().catch(e=>{console.error(e);process.exit(1)});
