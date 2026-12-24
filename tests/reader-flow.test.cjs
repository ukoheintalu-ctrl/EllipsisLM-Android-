const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const htmlPath=process.argv[2]||'app/src/main/assets/index.html',dir=path.dirname(htmlPath);
const html=fs.readFileSync(htmlPath,'utf8'),code=fs.readFileSync(path.join(dir,'reader-flow.js'),'utf8');
let profile='fast',settings={},calls=[],answers=[],renders=[],submitted=[],state={apiProvider:'koboldcpp',koboldcpp_context_size:4096,responseLength:'long',enableResponseOptions:true,characters:[{id:'p',name:'Player',is_user:true},{id:'a',name:'Narrator'}],chat_history:[{id:'last',type:'chat',character_id:'a',content:'A message arrives. The light is'}]};
let narrative='story1',composer={value:''},repairEl={classList:{toggle(){},add(){}}};
const env=vm.createContext({console,Date,JSON,AbortController,DOMException,Set,Map,setTimeout,MobileEdition:{profile:()=>profile,isFast:s=>s.apiProvider==='koboldcpp'&&profile!=='full'},StateManager:{data:{globalSettings:settings},saveGlobalSettings(){},getLibrary:()=>({active_narrative_id:narrative})},ReactiveStore:{state},APIService:{async callAI(prompt,isJson,signal,silent,opts){calls.push({prompt,isJson,silent,opts});if(signal?.aborted)throw new DOMException('Aborted','AbortError');const v=answers.shift();if(v instanceof Error)throw v;if(typeof v==='function')return await v();return v;}},document:{getElementById:id=>id==='chat-input'?composer:id==='reader-repair-container'?repairEl:null}});
const a=html.indexOf('            maybeGenerateResponseOptions() {'),b=html.indexOf('            /**\n             * Handles the selection of a response option.',a);
assert(a>0&&b>a);
vm.runInContext(code+'\nthis.R=ReaderFlow;\nconst NarrativeController={RUNTIME:{activeRequestAbortController:null},_getLastVisibleChatMessage(){return ReactiveStore.state.chat_history.at(-1)},_isModelConfigured:()=>true,updateChatInputShrinkState(){},_clearResponseOptions(){ReaderFlow.cancelChoices()},sendMessage(){this.sent=\"\"+document.getElementById(\"chat-input\").value},'+html.slice(a,b)+'};this.N=NarrativeController;',env);
const R=env.R,N=env.N;R.renderChoices=(_,key,options,status)=>renders.push({key,options,status});
(async()=>{
 assert.equal(R.storyBudget(state),512);
 profile='balanced';assert.equal(R.storyBudget(state),768);profile='full';assert.equal(R.storyBudget(state),768);profile='fast';
 assert(R.storyBudget({...state,koboldcpp_context_size:1024})<=287);
 assert(R.complete('It was done.”'));assert(!R.complete('The intensity of'));assert(!R.complete('Mr.'));
 assert.equal(R.completePrefix('A message arrives. The light is'),'A message arrives.');
 assert.equal(R.join('The intensity of','the pulse rose sharply.'),'The intensity of the pulse rose sharply.');
 assert.equal(R.join('The intensity of','The intensity of the pulse rose sharply.'),'The intensity of the pulse rose sharply.');
 answers=[{text:'A message arrives. The light is',finishReason:'length'},{text:'growing brighter.'}];
 calls=[];let result=await R.completeTurn({text:'## ROLE\nNarrator\n## NEXT RESPONSE\nWrite prose.',images:[]},state,new AbortController().signal,{returnMeta:true});
 assert.equal(result.text,'A message arrives. The light is growing brighter.');
 assert(result.limitReached&&result.repaired);
 assert.equal(calls.length,2);assert.equal(calls[0].opts.max_tokens,512);assert(calls[0].opts.readerStoryTurn);assert(calls[1].opts.max_tokens===112&&calls[1].opts.skipCharacterStops);
 assert(calls[0].prompt.text.includes('Finish on a complete sentence'));
 answers=[{text:'A complete passage ends here.',finishReason:'length'}];calls=[];
 result=await R.completeTurn('story',state,new AbortController().signal,{});
 assert.equal(result.text,'A complete passage ends here.');assert.equal(calls.length,1);
 answers=[{text:'A message arrives. The light is'},{text:'still'}];calls=[];
 result=await R.completeTurn('story',state,new AbortController().signal,{});
 assert.equal(result.text,'A message arrives.');assert.equal(calls.length,2);
 answers=[Error('connection failed')];assert.equal(await R.repair('A message arrives. The light is',state,new AbortController().signal,'',false),'A message arrives. The light is');
 settings.finishStorySentences=false;answers=[{text:'A message arrives. The light is'}];calls=[];
 assert.equal((await R.completeTurn('story',state,new AbortController().signal,{})).text,'A message arrives. The light is');assert.equal(calls.length,1);settings.finishStorySentences=true;
 assert.equal(R.parseChoices('1. I examine the message.\n2. I alert my captain.\n3. I pause and plan.\n4. I call for assistance.').length,4);
 assert.equal(R.parseChoices('1. I examine the message. 2. I alert my captain. 3. I pause and plan. 4. I call for assistance.').length,4);
 assert.equal(R.parseChoices('[{"label":"Scan","prompt":"I scan the area."},{"label":"Ask","prompt":"I ask for details."}]').length,2);
 for(const mode of ['fast','balanced','full']){
   profile=mode;R.cancelChoices();R.choiceCache.clear();renders=[];calls=[];
   answers=['1. I examine the message.\n2. I alert my captain.\n3. I pause and plan.\n4. I call for assistance.'];
   assert(N.maybeGenerateResponseOptions());await new Promise(r=>setTimeout(r,0));
   assert.equal(renders[0].options.length,4);assert(renders[0].status.startsWith('Starter choices'));
   assert.equal(renders.at(-1).options.length,4);assert(renders.at(-1).status.includes('Scene-specific'));
   assert.equal(calls.length,1);assert.equal(calls[0].opts.max_tokens,192);
 }
 // Network/model failure never hides the custom and starter actions.
 R.cancelChoices();R.choiceCache.clear();renders=[];answers=[Error('offline')];
 await R.requestChoices(N);assert.equal(renders.at(-1).options.length,4);assert(renders.at(-1).status.includes('write your own'));
 const key=R.choiceState.key;
 R.submitAction('I choose my own path and speak to the captain.',key);assert.equal(N.sent,'I choose my own path and speak to the captain.');
 // CYOA disabled: no AI calls. A stale completion cannot update a newer scene.
 state.enableResponseOptions=false;calls=[];assert.equal(N.maybeGenerateResponseOptions(),false);assert.equal(calls.length,0);state.enableResponseOptions=true;
 R.cancelChoices();R.choiceCache.clear();renders=[];let resolve;
 answers=[()=>new Promise(r=>resolve=r)];
 const pending=R.requestChoices(N);R.cancelChoices();state.chat_history.push({id:'next',type:'chat',character_id:'a',content:'A new scene begins.'});resolve('1. I inspect the scene.\n2. I ask a question.');
 await pending;assert.equal(renders.length,1);
 // Verify real patched adapter and app integration, not just standalone helpers.
 assert(html.includes('finishReason: rawResult?.finishReason'));
 assert(html.includes('return { text: finalContent, thinking: finalThinking, finishReason };'));
 assert(html.includes('ReaderFlow.completeTurn(prompt, state'));
 assert(html.includes('ReaderFlow.requestChoices(this)'));
 assert(html.includes('id="reader-story-token-limit"')&&html.includes('id="reader-repair-button"'));
 assert(!html.slice(a,b).includes('MobileEdition.isFast'));
 assert(code.includes('Write my own')&&code.includes('Send my action'));
 console.log('PASS: adaptive token budgets, one bounded finishing pass, complete sentence fallback, original saved text protection, CYOA in all profiles, immediate fallbacks, custom action dispatch, stale choice cancellation and integration.');
})().catch(e=>{console.error(e);process.exit(1)});
