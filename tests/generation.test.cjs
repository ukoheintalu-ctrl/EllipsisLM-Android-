const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const file=process.argv[2],html=fs.readFileSync(file,'utf8'),dir=path.dirname(file);
const code=n=>fs.readFileSync(path.join(dir,n),'utf8');
let s,requests=[],imageCalls=0,imagesEnabled=true,failImage=false,eventFail=false,roll=0,rendered=0;
const math=Object.create(Math);math.random=()=>roll;
const defaults={event_master_base_prompt:'Default event',visual_master_base_prompt:'Default visual',prompt_response_options_gen:'Default choices',swarm_scratchpad_prompt:'Default scratchpad',swarm_director_prompt:'Default director',prompt_objectivity_thoughts:'Default thoughts',prompt_objectivity_description:'Default objective'};
const sample='The lamp flickered. Mira opened the gate. "Come inside," she said. The wind died down.\n\nThe hall was quiet. A clock chimed. She glanced at the door.\n\nA stranger appeared. A lantern glowed.';
const ctx=vm.createContext({console:{log(){},warn(){},error(){},group(){},groupCollapsed(){},groupEnd(){}},Math:math,DOMException,AbortController,setTimeout,clearTimeout,document:{querySelector(){return null},getElementById(){return null}},window:{},StateManager:{getState:()=>s,data:{globalSettings:{mobilePerformance:'fast',readerMaxTokens:1536}},getLibrary:()=>({active_narrative_id:'test'}),saveState(){throw Error('prompt preview must not save')}},
 ReactiveStore:{get state(){return s},getCharacter:id=>s.characters.find(c=>c.id===id),getActiveLocationCharacters:()=>[],getTriggeredDynamicLore:()=>[],forceSave(){}},
 UTILITY:{stripThinking:x=>String(x),getHardcodedSystemPrompts:()=>defaults,getDefaultSystemPrompts:()=>defaults,extractAndParseJSON:()=>null},
 APIService:{async callAI(p,_json,signal,_silent,o={}){
    const text=typeof p==='string'?p:p.text;requests.push({text,o});
    if(signal?.aborted)throw new DOMException('Aborted','AbortError');
    if(o.mobileAgent==='event'||o.mobileAgent==='eventManual'){if(eventFail)throw Error('offline');return 'A clock stops.';}
    if(o.mobileAgent==='visual'||o.mobileAgent==='visualManual')return 'A lantern in a stone hall';
    if(o.readerStoryTurn||o.returnMeta)return {text:sample,finishReason:'stop'};
    if(o.mobileAgent==='director')return 'Mira observes the doorway.';
    return 'Mira watches the door.';
 },getLastThinking:()=>null},
 UIManager:{isImageGenEnabled:()=>imagesEnabled,showLoadingSpinner(){},hideLoadingSpinner(){},showNotification(){},renderChat(){rendered++},showTypingIndicator(){},hideTypingIndicator(){}},
 DBService:{async saveImage(){}},ImageGenerationService:{async generateImage(){imageCalls++;if(failImage)throw Error('offline');return {size:123}}}
});
vm.runInContext(['generation-options.js','mobile-agents.js','mobile-edition.js','reader-flow.js','story-memory.js'].map(code).join('\n')+'\nglobalThis.G=GenerationOptions;globalThis.A=MobileAgents;globalThis.M=MobileEdition;globalThis.R=ReaderFlow;',ctx);
const {G,A,M,R}=ctx;
function method(name,last=false){const start=html.indexOf('            '+name);assert(start>=0,name);const end=last?html.indexOf('\n            }\n        };',start)+14:html.indexOf('\n            },',start)+14;assert(end>start,name);return html.slice(start,end);}
function object(name){let start=html.indexOf('        const '+name+' = {');assert(start>=0);let end=html.indexOf('\n        };',start)+11;return html.slice(start,end);}
const builders=['buildDefaultPrompt(','buildKoboldTemplatedPrompt(','_getSmartHistorySlice(','_getReplacer(','buildPrompt(','buildEventMasterPrompt()','buildSwarmScratchpadPrompt(','buildSwarmDirectorPrompt(','buildObjectivityDescriptionPrompt('];
const methods=builders.map(n=>method(n)).concat(method('buildSwarmCharacterResponsePrompt(',true)); 
vm.runInContext('globalThis.PromptBuilder={'+methods.join(',')+`,_buildStatsContext(){return sPlaceholder()},getPromptComponents(id,history,customInstruction,isDirectMessage){const charToAct=ReactiveStore.getCharacter(id),s=StateManager.getState();return {charToAct,customInstruction,isDirectMessage,system_prompt:GenerationOptions.system(s,charToAct),characters:charToAct.name,history:history||s.chat_history,event_master_prompt:s.event_master_prompt,stats_context:MobileAgents.flags(s).stats?'Health 100':'',location_context:'Harbor'};}};function sPlaceholder(){return MobileAgents.flags(StateManager.getState()).stats?'Health 100':'';}` ,ctx);
vm.runInContext(object('TextFormatter')+'\n'+object('VisualMaster')+'\n'+object('SwarmOrchestrator')+'\nglobalThis.T=TextFormatter;globalThis.V=VisualMaster;globalThis.S=SwarmOrchestrator;',ctx);
vm.runInContext('globalThis.NarrativeController={'+method('async checkEventMaster(')+',RUNTIME:{},getActiveParticipantIds(){return ["m"]},determineSwarmSpeakerAndCandidates(){const m=ReactiveStore.getCharacter("m");return {primarySpeaker:m,candidates:[m]}}};',ctx);
const P=ctx.PromptBuilder,N=ctx.NarrativeController,V=ctx.V,T=ctx.T,S=ctx.S;
const flags=['enableAnalysis','enableStats','enableJournal','enableAutoStaticKnowledge','enableLivingPersona','enableResponseOptions','enableTextMode','swarmMode'];
const make=(mask=255)=>({apiProvider:'koboldcpp',narrativeId:'test',responseLength:'normal',responseStyle:'normal',system_prompt:'CUSTOM SYSTEM {character_name}',event_master_base_prompt:'When appropriate twist {chat_history}',visual_master_base_prompt:'Scene custom {chat_history}',event_master_probability:20,visual_master_probability:20,characters:[{id:'m',name:'Mira',description:'A guide',model_instructions:'Character rules',is_active:true},{id:'u',name:'Player',is_user:true,is_active:true}],gameState:{resources:[{name:'Map',value:1}],journal:[]},static_entries:[],chat_history:[{type:'chat',character_id:'u',content:'I approach the threshold.'},{type:'chat',character_id:'m',content:'The lamp flickers.'}],...Object.fromEntries(flags.map((k,b)=>[k,!!(mask&(1<<b))]))});
(async()=>{
 let total=0;
 for(const profile of ['fast','balanced','full']){
  ctx.StateManager.data.globalSettings.mobilePerformance=profile;
  const budgets=['short','medium','long','novel'].map(responseLength=>R.storyBudget({...make(),responseLength}));
  assert(budgets[0]<budgets[1]&&budgets[1]<=budgets[2]&&budgets[2]<=budgets[3],String(budgets));
  for(const length of ['normal','short','medium','long','novel'])for(const style of ['normal','prose','roleplay'])for(let mask=0;mask<256;mask++){
    s=make(mask);s.responseLength=length;s.responseStyle=style;requests=[];const input=P.buildPrompt('m');
    const result=await R.completeTurn(input,s,null,{returnMeta:true});
    assert(result.text&&R.complete(result.text));assert.equal(requests.length,1);
    assert(requests[0].text.includes(G.lengthRule(s)));assert(requests[0].text.includes(G.styleRule(s)));
    assert(requests[0].text.includes('CUSTOM SYSTEM Mira'));
    assert.equal(requests[0].o.max_tokens,R.storyBudget(s));
    assert.equal(result.text,sample,'Returned local prose is preserved; length is controlled by prompt and token budget before generation.');
    const formatted=style==='prose'?T.toProse(result.text):style==='roleplay'?T.toRoleplay(result.text):result.text;
    assert(formatted.trim());total++;
  }
 }
 assert.equal(total,11520);
 assert.equal(T.toProse('The hall was quiet.\n\nThe clock chimed.'),'The hall was quiet.\n\nThe clock chimed.');
 assert(T.toProse('*Mira enters.* Hello.').includes('"Hello."'));
 const rp=T.toRoleplay('Mira approaches. “Hello.”\n\nThe wind dies.');assert(rp.includes('*Mira approaches.*')&&rp.includes('Hello.')&&rp.includes('\n\n'));
 // Event master probabilities and preview/DM behavior, forced/manual event, offline failure.
 s=make();s.event_master_probability=0;requests=[];await N.checkEventMaster();assert.equal(requests.length,0);
 s.event_master_probability=20;roll=.21;await N.checkEventMaster();assert.equal(requests.length,0);
 roll=.19;await N.checkEventMaster();assert.equal(requests.length,1);assert.equal(s.event_master_prompt,'A clock stops.');
 const read=P.buildPrompt('m');assert(read.text.includes('A clock stops.'));assert.equal(s.event_master_prompt,'A clock stops.');
 assert(!P.buildPrompt('m',false,null,'PRIVATE',true).text.includes('A clock stops.'));
 assert(!P.buildPrompt('u',true).text.includes('A clock stops.'));G.consumeEvent(s,G.event(s));assert.equal(s.event_master_prompt,'');
 s.event_master_probability=0;await N.checkEventMaster(true);assert.equal(s.event_master_prompt,'A clock stops.');G.consumeEvent(s,G.event(s));
 eventFail=true;await N.checkEventMaster(true);assert.equal(s.event_master_prompt,'');eventFail=false;
 // Director orchestration, real custom templates, settings, and event injection.
 for(const profile of ['fast','balanced','full'])for(const style of ['normal','prose','roleplay']){
   s=make();ctx.StateManager.data.globalSettings.mobilePerformance=profile;s.responseLength='medium';s.responseStyle=style;
   s.event_master_prompt='A clock stops.';s.swarm_scratchpad_prompt='CUSTOM SCRATCH {character_name}';s.swarm_director_prompt='CUSTOM DIRECTOR {primary_speaker}';s.prompt_objectivity_thoughts='CUSTOM THOUGHTS {character_name}';s.prompt_objectivity_description='CUSTOM OBJECTIVE {character_name} {history}';requests=[];
   const result=await S.runTurn('I enter.',s,new AbortController().signal,'m');assert(result.charResponses[0].prose);assert(requests.some(r=>r.text.includes('CUSTOM OBJECTIVE Mira')));assert(requests.some(r=>r.text.includes('CUSTOM SCRATCH Mira')&&r.text.includes('CUSTOM THOUGHTS Mira')));assert(requests.some(r=>r.text.includes('CUSTOM DIRECTOR Mira')&&r.text.includes('A clock stops.')));assert(requests.some(r=>r.o.readerStoryTurn&&r.text.includes('A clock stops.')&&r.text.includes(G.styleRule(s))));
 }
 s=make();s.prompt_response_options_gen='CUSTOM CYOA {user_character}: {last_response}';assert(R.choicePrompt(s,s.chat_history[1]).includes('CUSTOM CYOA Player: The lamp flickers.'));
 assert.equal(G.fill('{character_name} {character_name} {unknown}',{character_name:'$&'}),'$& $& {unknown}');
 // Actual VisualMaster with mock image backend, no dependency on text switches.
 for(const mask of [0,255,1,128,64]){
   s=make(mask);imageCalls=0;requests=[];roll=.1;s.visual_master_probability=0;assert.equal(V.checkTrigger(),null);
   s.visual_master_probability=20;roll=.21;assert.equal(V.checkTrigger(),null);
   imagesEnabled=false;roll=.1;assert.equal(V.checkTrigger(),null);imagesEnabled=true;
   await V.checkTrigger();assert.equal(imageCalls,1);assert(s.chat_history.some(m=>m.type==='visual_event'&&!m.isLoading));assert.equal(V.RUNTIME.isProcessing,false);assert(requests.some(r=>r.o.mobileAgent==='visual'));
   failImage=true;await V.checkTrigger();assert(!s.chat_history.some(m=>m.isLoading));assert.equal(V.RUNTIME.isProcessing,false);failImage=false;
 }
 assert(html.includes('await this.checkEventMaster(forceEventMaster,this.RUNTIME.activeRequestAbortController.signal)'));
 assert(html.includes("if(result.charResponses?.length)GenerationOptions.consumeEvent(state,usedEvent)"));
 assert(html.includes('GenerationOptions.chance(globals.default_event_master_probability)'));
 assert(html.includes('GenerationOptions.chance(globals.default_visual_master_probability)'));
 assert(html.includes('responseStyle: globals.default_responseStyle'));
 console.log('PASS: '+total+' actual generation-function combinations (3 profiles × 5 lengths × 3 styles × 256 agent masks), plus 9 Director orchestration cases, Event/Visual chance, template substitution, formatting, and failure fallbacks. Model/image responses are simulated.');
})().catch(e=>{console.error(e);process.exit(1)});
