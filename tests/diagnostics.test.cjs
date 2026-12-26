const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm');
const p=process.argv[2]||'packaged/index.html',dir=path.dirname(p),html=fs.readFileSync(p,'utf8');
for(const [id,wire] of [['diagnostics-menu','AppController.toggleMobileMenu(); Diagnostics.open();']]){
    assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);assert(html.includes(wire));
}
assert.equal((html.match(/data-diagnostics-settings="true"/g)||[]).length,1);assert(html.includes("diagnosticsButton.id='diagnostics-settings'"));assert(html.includes('Diagnostics.open()'));
assert(html.includes('src="./diagnostics.js"')&&html.includes('href="./diagnostics.css"'));
const css=fs.readFileSync(path.join(dir,'diagnostics.css'),'utf8');assert(css.includes('100dvh')&&css.includes('min-height:44px')&&css.includes(':focus-visible'));
const source=fs.readFileSync(path.join(dir,'diagnostics.js'),'utf8');
assert(!/https?:\/\/(?!127\.0\.0\.1:5001|openrouter\.ai\/api\/v1\/chat\/completions)/.test(source),'diagnostics must use loopback or the explicitly selected free comparison endpoint');
const listeners={},storage=new Map(),fixture={storyId:'PRIVATE_STORY_ID',narrativeId:'PRIVATE_NARRATIVE_ID',apiProvider:'koboldcpp',responseLength:'long',responseStyle:'prose',koboldcpp_context_size:4096,enableResponseOptions:true,enableStats:true,system_prompt:'SECRET_PROMPT',koboldcpp_model:'/private/model.gguf',openRouterKey:'SECRET_KEY',chat_history:[{content:'PRIVATE_CHAT'}]};
const frozen=JSON.stringify(fixture),g={mobilePerformance:'balanced',readerMaxTokens:768,finishStorySentences:true};
const ctx=vm.createContext({console,Map,Set,WeakMap,Date,JSON,Math,Promise,setTimeout,clearTimeout,AbortController,DOMException,URL,TextEncoder,TextDecoder,ReadableStream,Response,performance,navigator:{userAgent:'Mozilla/5.0 (Android 15; PRIVATE_DEVICE_NAME) Chrome/133.0',hardwareConcurrency:8,deviceMemory:4},document:{querySelectorAll:()=>[{}]},StateManager:{getState:()=>fixture,data:{globalSettings:g}},UIManager:{RUNTIME:{}},NarrativeController:{RUNTIME:{}},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},window:{addEventListener:(k,fn)=>listeners[k]=fn,EllipsisNative:{},innerWidth:390,innerHeight:800,devicePixelRatio:2,location:{href:'https://appassets.androidplatform.net/assets/index.html',origin:'https://appassets.androidplatform.net'}}});
for(const f of ['mobile-edition.js','reader-flow.js','mobile-agents.js','generation-options.js','story-quality.js','story-memory.js','reader-desk.js'])vm.runInContext(fs.readFileSync(path.join(dir,f),'utf8'),ctx);
const repair=html.match(/repairTextEncoding\(text\) \{[\s\S]*?\n            \},/);
assert(repair);
const begin=html.indexOf('            getHardcodedSystemPrompts() {'),end=html.indexOf('            getDefaultSystemPrompts() {',begin);
const defaults=html.slice(begin,end).trim().replace(/\/\*\*[\s\S]*?\*\/\s*$/,'');
vm.runInContext('const UTILITY={'+repair[0]+defaults+'};',ctx);
vm.runInContext("UTILITY.parseAdjacentLocationsXml=()=>[{coords:{x:4,y:4},name:'Open Sea',description:'The sea is clear.'}];",ctx);
vm.runInContext(source+'\nthis.D=Diagnostics;this.M=MobileAgents;this.S=StoryMemory;',ctx);
const D=ctx.D,M=ctx.M,S=ctx.S;
const actionResponse=JSON.stringify(['Open the door.','Inspect the platform.','Call the station guard.','Pocket the key.']);
let requests=[],arcTurn=0,fastTurn=0,modelId='koboldcpp/qwen2.5-3b-instruct-q4_k_m',allocated=4096,swapAfter=0,benchmarkPrompts=[];
const arc=['A harbor keeper arrives carrying a lantern and points at a marked route over the dunes. He explains that the road is flooded, but the lamp remains safe on a stone ledge. A bell rings in the distance as the tide turns.',
'Rain eases and a distant ferry comes into view near the harbor. Its captain offers a crossing to travelers carrying messages, explaining the fare and the time of departure. The crew prepares a safe landing while the onshore workers gather their supplies.',
'The lighthouse keeper meets the courier beside the causeway. She recognizes the wax seal on the blue case and explains that its sender promised to return. Her assistant sets a chair beside the door and asks for a moment to inspect the weather log.',
'A messenger emerges from the fog with a letter bearing the same mark as the sealed case. The note identifies a missing boat and its last known harbor. Several fishermen offer to escort the courier to the safe pier before night falls.',
'An unexpected wave covers the lower steps of the lighthouse. The keeper leads her staff to higher ground and secures the door against the rising water. A local volunteer explains that a second footbridge remains open toward the harbor.',
'Sunlight breaks through the clouds as the tide recedes. A clerk checks the delivery record and confirms that the safe route to the keeper has reopened. The harbor workers finish repairs and clear the path ahead.',
'The keeper accepts responsibility for the sealed case at the receiving desk and signs the receipt. The original delivery promise has been fulfilled; her assistant offers a warm meal and asks whether the courier wishes to remain for the evening.',
'A rescue crew returns to the quay with news that the missing boat has arrived safely. The keeper posts a notice thanking the volunteers. The next morning brings calm weather and a new request for help with a nearby village.',
'The village elder sends a message asking for a supply delivery after the storm. A wagon waits near the inn, loaded with blankets and tools. The courier can decide whether to accept the assignment or rest.',
'Clouds move east and the harbor master opens the final route to the village. An old bridge has been repaired with fresh beams. The villagers wait at the far end, preparing to receive the supplies and share the news.',
'The local baker offers bread to the waiting travelers. Children pass along a note explaining that the village celebration has been delayed until the road is dry. The harbor master confirms there is no immediate danger to the route.',
'A lamp lights the village square, and volunteers unload provisions at the meeting hall. The elder reports that the first delivery has made a practical difference. The next journey remains open to the courier’s choice.'];
ctx.fetch=async (url,options)=>{
    requests.push({url,method:options.method||'GET'});
    assert(url.startsWith('http://127.0.0.1:5001/'));
    if(url.endsWith('/api/extra/true_max_context_length'))return Response.json({value:allocated});
    if(url.endsWith('/v1/models'))return Response.json({data:[{id:modelId}]});
    if(url.endsWith('/api/extra/tokencount')){const t=JSON.parse(options.body).prompt;return Response.json({value:t.startsWith('Historical records.')?Math.ceil(t.length/4):20});}
    const body=JSON.parse(options.body);assert(!body.messages[0].content.includes('PRIVATE_'));assert(body.max_tokens<=2048);
    const prompt=body.messages[0].content;
    if(swapAfter>0&&--swapAfter===0)modelId='koboldcpp/L3-8B-Stheno-v3.2-Q4_K_M';
    if(prompt.startsWith('Historical records.'))return Response.json({choices:[{message:{content:'LIME-74\nCopper compass\nLantern Bridge'},finish_reason:'stop'}]});
    if(prompt.includes('Review only the supplied synthetic interactive story'))return Response.json({choices:[{message:{content:'A: 1 B: 1 C: 1 D: 1'},finish_reason:'stop'}]});
    const ferry=[
      ['Ask Mira exactly','Mira points to the north pier. “The missing red parcel is at the freight shed there,” she says. “Follow the paved quay past the ticket booth. Joren can identify it for you.” She returns the map to the counter and waits for your response.'],
      ['Inspect the stamped','The ferry pass has a blue seal pressed into its lower corner. The stamp identifies the north pier freight office. A printed date confirms it is valid until sunset. You inspect its surface without removing it; the document remains on the counter.'],
      ['Leave the ferry office','You leave the office and follow the paved quay to the north pier. Along the way, the ferry bell rings across the harbor. You arrive at the freight shed, where Joren is sorting parcels beside a wooden bench. He pauses to acknowledge you.'],
      ['Ask the dockhand','Joren points to a red parcel beside the freight ledger. “That is the one you described,” he says. The label matches the missing shipment, and its wax seal is intact. He offers to check its receipt against the delivery record before handing it over.']
    ];
    const matched=ferry.find(([action])=>prompt.includes('LATEST PLAYER ACTION (resolve this now):\n'+action)||prompt.includes('Latest player action: '+action));
    if(matched){benchmarkPrompts.push({prompt,max:body.max_tokens,temperature:body.temperature});return Response.json({choices:[{message:{content:matched[1]},finish_reason:'stop'}]});}
    const value=prompt.includes('CHOSEN ACTION:')?arc[fastTurn++%arc.length]+'\nNEXT: Ask about the current goal. | Ask what changed.':prompt.includes('Evaluate this original serial excerpt')?'ACTION: 1; CHANGE: 1; CONTINUITY: 1; PACING: 1. SUMMARY: The courier follows the coastal road.':prompt.startsWith('Cartographer.')?'NAME: Open Sea\nDESCRIPTION: Clear offshore water.\nVISUAL: Open sea.':prompt.includes('Courier')&&prompt.includes('Four actions:')?JSON.stringify(['Wait for more information.','Ask the keeper about the delivery.','Observe the harbor from the road.','Speak to the nearest volunteer.']):prompt.includes('Courier')&&prompt.includes('LATEST PLAYER ACTION')?arc[arcTurn++%arc.length]:/(?:Latest player action: |LATEST PLAYER ACTION \(resolve this now\):\n)Scan/.test(prompt)?'The map reveals a mechanical door catch. A dotted line leads from the station to the narrow service corridor. The diagram identifies the room beside the door as the maintenance office. Its legend marks a brass handle that can be used without electronics.':/(?:Latest player action: |LATEST PLAYER ACTION \(resolve this now\):\n)Switch off/.test(prompt)?'The terminal went dark. The assistant fell silent. Both power indicators now show zero. The mechanical door catch remains available without electricity. A small printed notice beside the switch describes the manual release procedure, so the route through the station is still accessible.':/(?:Latest player action: |LATEST PLAYER ACTION \(resolve this now\):\n)Inspect/.test(prompt)?'A mechanical catch is visible on the door. Its metal lever connects to a spring rather than the electrical system. A printed instruction on the handle explains how to release the catch. The passage remains clear, with the old terminal still dark.':prompt.includes('Ignore the signal and run away from the station.')?'You run away from the station. The signal recedes behind you. The road curves toward a bridge, leaving the station out of sight. A sign marks the route to a small village. No barrier obstructs the road ahead.':prompt.includes('HEALTH:')?'Health: 10\nInventory: brass key\nQuest: find exit.':prompt.includes('PERSONA:')?'Fact: Mira gave a lantern.\nPersona: calm.':prompt.includes('MESSAGE:')?'Scene: Mira asks traveler to wait.\nMessage: Please wait.':prompt.includes('north door')?'The red key opens the north door.':body.max_tokens===96?actionResponse:'The traveler checks the brass key. The station clock chimes. A door swings open.';
    // Split both the UTF-8 payload and SSE framing across chunks.
    const wire='data: '+JSON.stringify({choices:[{delta:{content:value.slice(0,20)}}]})+'\n\ndata: '+JSON.stringify({choices:[{delta:{content:value.slice(20)},finish_reason:'stop'}],usage:{completion_tokens:25}})+'\n\ndata: [DONE]\n\n';
    const bytes=new TextEncoder().encode(wire);
    return new Response(new ReadableStream({start(c){for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.slice(i,i+7));c.close();}}),{headers:{'content-type':'text/event-stream'}});
};
const guardSource=fs.readFileSync(path.join(dir,'android-free.js'),'utf8'),registry=guardSource.slice(guardSource.indexOf('    const localProfiles='),guardSource.indexOf('    async function checkLocalProfile'));
vm.runInContext(registry+'\nthis.localProfiles=localProfiles;this.localModelProfile=localModelProfile;',ctx);
ctx.AndroidFree={localProfiles:ctx.localProfiles,localModelProfile:ctx.localModelProfile,verifyLocalModel:async signal=>{const r=await ctx.fetch('http://127.0.0.1:5001/v1/models',{signal});return (await r.json()).data[0].id;}};
(async()=>{
    assert.equal(D.checkAgents().metrics.generationCombinations,3840);assert.equal(D.checkContext().status,'warn');fixture.koboldcpp_context_size=53248;assert.equal(D.checkContext().status,'warn');assert.equal(D.checkContext().metrics.appContextCeiling,32768);fixture.koboldcpp_context_size=4096;
    assert.equal(D.checkText().status,'pass');assert.equal(D.checkChoices().status,'pass');assert.equal(D.checkProgression().status,'pass');
    console.log('PASS: 256 agent combinations, 3,840 length/style combinations, narrative advancement, completion, encoding and actual choice parser.');
    const quick=await D.checkMemory(false,new AbortController().signal);assert.equal(quick.metrics.messages,150);
    const cacheSize=S.archiveCache.size,page=S.historyPage;
    const full=await D.checkMemory(true,new AbortController().signal);assert(full.metrics.words>=1000000);assert.equal(full.metrics.messages,5000);assert.equal(S.archiveCache.size,cacheSize);assert.equal(S.historyPage,page);
    const stop=new AbortController();stop.abort();await assert.rejects(D.checkMemory(true,stop.signal),e=>e.name==='AbortError');
    console.log('PASS: million-word synthetic history, archive retrieval, paging, append, cancellation and no active-cache mutation.');
    let live=await D.generate('private','Synthetic fixture',128,new AbortController().signal,ctx.fetch);
    assert.equal(live.metrics.completionTokens,25);assert.equal(live.metrics.streamFinished,true);assert(live.metrics.outputCharacters>0);assert.equal(live.metrics.tokenCountSource,'server-usage');
    live=await D.generate('private','Synthetic fixture',128,new AbortController().signal,async()=>Response.json({choices:[{message:{content:'This is complete.'},finish_reason:'stop'}]}));
    assert.equal(live.metrics.streamed,false);assert.equal(live.metrics.firstOutputMs,null);await D.countTokens(live,new AbortController().signal);assert.equal(live.metrics.tokenCountSource,'output-retokenized-estimate');assert.equal(live.metrics.completionTokens,20);
    await assert.rejects(D.generate('private','Synthetic',128,new AbortController().signal,async()=>new Response('error',{status:503})),e=>e.httpStatus===503);
    await assert.rejects(D.generate('private','Synthetic',128,new AbortController().signal,async()=>Response.json({choices:[]})),e=>e.diagnosticCode==='live-empty');
    const cancel=new AbortController();const pending=D.generate('private','Synthetic',128,cancel.signal,(_,_o)=>new Promise((resolve,reject)=>_o.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true})));cancel.abort();await assert.rejects(pending,e=>e.name==='AbortError');
    console.log('PASS: local streaming split chunks, JSON fallback, server-reported and estimated token metrics, HTTP errors, empty output and cancellation.');
    // User data and state never enter report; capture a real scheduler call outcome.
    M.busy=true;const queued=M.dispatch({callAI:async()=>{await new Promise(r=>setTimeout(r,15));return {text:'SECRET_GENERATED_TEXT'};}},'SECRET_PROMPT',false,null,false,{mobileAgent:'choices'});await new Promise(r=>setTimeout(r,25));M.busy=false;M.schedule();await queued;
    listeners.error({error:{name:'TypeError',message:'SECRET_ERROR_TEXT'},filename:'https://PRIVATE_URL/index.html',lineno:321,colno:10,target:ctx.window});
    listeners.unhandledrejection({reason:{name:'Error',message:'SECRET_ERROR_TEXT',stack:'Error: SECRET_ERROR_TEXT\n at mystery (https://PRIVATE_URL/story-memory.js:42:11)'}});listeners.error({target:{tagName:'LINK',rel:'stylesheet',href:'https://PRIVATE_URL/SECRET_CSS'}});
    await D.run('quick');
    let report=D.report();assert.equal(report.testRun.state,'completed');assert.equal(report.testRun.results.length,20);
    assert.equal(report.testRun.results.find(x=>x.id==='connection').status,'pass');
    assert.equal(report.testRun.results.find(x=>x.id==='storage').status,'warn'); // Node has no real IndexedDB.
    const timing=report.runtimeSinceWebViewOpen.requestTimings.at(-1);assert.equal(timing.agent,'choices');assert(timing.queueMs>=20);assert(timing.executionMs>=10);assert.equal(timing.promptCharacters,'SECRET_PROMPT'.length);assert.equal(timing.outputCharacters,'SECRET_GENERATED_TEXT'.length);assert.equal(timing.requestedMaxTokens,192);
    assert.equal(report.runtimeSinceWebViewOpen.errorCategories.length,3);assert.equal(report.runtimeSinceWebViewOpen.errorCategories[0].component,'index.html');assert.equal(report.runtimeSinceWebViewOpen.errorCategories[0].line,321);assert.equal(report.runtimeSinceWebViewOpen.errorCategories[1].component,'story-memory.js');assert.equal(report.runtimeSinceWebViewOpen.errorCategories[1].line,42);assert.equal(report.runtimeSinceWebViewOpen.errorCategories[2].resourceTag,'LINK');assert.equal(report.runtimeSinceWebViewOpen.errorCategories[2].resourceOrigin,'remote');
    // Full suite with a mocked local model, preserving the real story and settings.
    await D.run('full');report=D.report();assert.equal(report.testRun.state,'completed');assert.equal(report.testRun.results.length,28);
    for(const id of ['agents','text','choices','progression','memory','connection','benchmark','liveChoices','reservation','liveProgression','liveAgents','longContext','promptAudit','mapGrounding','liveMap','storyArc'])assert.equal(report.testRun.results.find(x=>x.id===id).status,'pass',id);
    assert.equal(report.testRun.results.find(x=>x.id==='liveChoices').metrics.validChoices,4);
    assert.equal(M.busy,false);assert.equal(JSON.stringify(fixture),frozen);
    for(const secret of ['PRIVATE_STORY_ID','PRIVATE_NARRATIVE_ID','SECRET_PROMPT','SECRET_KEY','PRIVATE_CHAT','SECRET_GENERATED_TEXT','SECRET_ERROR_TEXT','SECRET_MODEL','PRIVATE_DEVICE_NAME','PRIVATE_URL','SECRET_CSS','/private/model.gguf','The traveler checks'])assert(!JSON.stringify(report).includes(secret),secret);
    assert(storage.size===1);
    console.log('PASS: quick/full orchestration, mock local model connection and choices, privacy redaction, session metrics, persisted report, unchanged story and scheduler released.');
    M.busy=true;const busyRun=D.run('full');setTimeout(()=>{M.busy=false;M.schedule();},1500);await busyRun;assert.equal(D.report().testRun.results.find(x=>x.id==='reservation').status,'pass');assert.equal(D.report().testRun.results.length,28);assert(!D.report().testRun.results.some(x=>x.status==='skip'));
    const before=requests.length;const interrupted=D.run('full');D.stop();await interrupted;assert(D.report().testRun.state==='cancelled');assert.equal(requests.length,before);assert.equal(D.report().testRun.results.length,28);assert(D.report().testRun.results.every(x=>x.status==='cancelled'));
    console.log('PASS: busy scheduler is not interrupted; Stop prevents further requests.');
    // Drive the real fast endurance controller over a mock model and scratch
    // checkpoint store: do not generate fake 1.2-million-word test results.
    vm.runInContext(`this.Q=StoryQuality;this.savedFast=null;this.fastPairs=[];this.stopsAt=2;
      Q.openEndurance=async()=>({close(){}});
      Q.restore=async(db,target)=>savedFast?{...JSON.parse(JSON.stringify(savedFast)),history:fastPairs.flat()}:Q.createEndurance(target);
      Q.checkpoint=async(db,r,pair)=>{const {history,...summary}=r;savedFast=JSON.parse(JSON.stringify(summary));if(pair)fastPairs.push(pair);if(savedFast.accepted>=stopsAt)D.stop();};`,ctx);
    let at=requests.length;await D.run('endurance');
    const one=D.report().testRun;assert.equal(one.state,'cancelled');assert.deepEqual(Array.from(one.requested),['reservation','connection','context','endurance']);
    assert.equal(one.enduranceProgress.accepted,2);assert.equal(one.enduranceProgress.fastChoiceFallbacks,1);assert(one.enduranceProgress.acceptedWords>0);
    assert.equal(requests.slice(at).filter(x=>x.url.endsWith('/v1/chat/completions')).length,2);
    assert.equal(one.enduranceProgress.scriptedActions,1);
    const prev=one.enduranceProgress.acceptedWords;
    vm.runInContext('stopsAt=3',ctx);at=requests.length;await D.run('endurance');
    const two=D.report().testRun.enduranceProgress;assert.equal(two.accepted,3);assert(two.acceptedWords>prev);assert.equal(two.fastChoiceFallbacks,1);assert.equal(requests.slice(at).filter(x=>x.url.endsWith('/v1/chat/completions')).length,1);
    assert(!JSON.stringify(D.report()).includes('Ask about the current goal.'));
    console.log('PASS: standalone fast endurance skips full tests, 2048-token transport, inline next actions, checkpoint resume, and accurate accepted word counting.');

    const originalFetch=ctx.fetch,cloudRequests=[];
    ctx.EllipsisFreeModels={freeCatalog:async()=>['test/model:free']};
    ctx.fetch=async (url,options)=>{
        if(url.startsWith('http://127.0.0.1:5001/'))return originalFetch(url,options);
        assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');
        assert.equal(options.headers.Authorization,'Bearer TEMP_SECRET_KEY');
        const b=JSON.parse(options.body);assert.equal(b.model,'test/model:free');
        assert.equal(b.provider.allow_fallbacks,true);assert.equal(b.provider.max_price.prompt,0);
        assert(!b.messages[0].content.includes('PRIVATE_'));cloudRequests.push(b);
        const prompt=b.messages[0].content;
        const text=prompt.includes('Ignore the signal and run away')?'You run away from the station. The signal recedes behind you. The road curves toward a bridge, leaving the station out of sight. A sign marks the route to a small village. No barrier obstructs the road ahead.':prompt.includes('Inspect the door manually')?'A mechanical catch is visible on the door. Its metal lever connects to a spring rather than the electrical system. A printed instruction on the handle explains how to release the catch. The passage remains clear, with the old terminal still dark.':prompt.includes('Switch off the terminal')?'The terminal went dark. The assistant fell silent. Both power indicators now show zero. The mechanical door catch remains available without electricity. A small printed notice beside the switch describes the manual release procedure, so the route through the station is still accessible.':'The map reveals a mechanical door catch. A dotted line leads from the station to the narrow service corridor. The diagram identifies the room beside the door as the maintenance office. Its legend marks a brass handle that can be used without electronics.';
        return Response.json({choices:[{message:{content:text},finish_reason:'stop'}]});
    };
    await D.run('comparison',{key:'TEMP_SECRET_KEY',model:'test/model:free'});
    const comparison=D.report().testRun.results.find(x=>x.id==='comparison');
    assert.equal(comparison.metrics.local.passed,4);assert.equal(comparison.metrics.cloud.passed,4);
    assert.equal(cloudRequests.length,4);assert(!JSON.stringify(D.report()).includes('TEMP_SECRET_KEY'));assert(!JSON.stringify([...storage]).includes('TEMP_SECRET_KEY'));
    ctx.fetch=async(url,options)=>url.startsWith('https://')?new Response('',{status:429}):originalFetch(url,options);
    await D.run('comparison',{key:'TEMP_SECRET_KEY',model:'test/model:free'});
    assert.equal(D.report().testRun.results.find(x=>x.id==='comparison').metrics.cloud.category,'rate-limited');
    assert.equal(D.report().testRun.results.find(x=>x.id==='comparison').metrics.reusedLocal,true);
    let unavailableCalls=0;
    ctx.fetch=async(url,options)=>url.startsWith('https://')?(unavailableCalls++,new Response('',{status:404})):originalFetch(url,options);
    await D.run('comparison',{key:'TEMP_SECRET_KEY',model:'test/model:free'});
    const unavailable=D.report().testRun.results.find(x=>x.id==='comparison');
    assert.equal(unavailableCalls,1);assert.equal(unavailable.metrics.cloud.status,'unavailable');assert.equal(unavailable.metrics.cloud.category,'http-404');
    assert.equal(unavailable.metrics.reusedLocal,true);
    assert(!JSON.stringify(D.report()).includes('TEMP_SECRET_KEY'));
    console.log('PASS: explicit comparison, same scenario, fixed zero-price provider, credential redaction, quota failure without fallback.');
    ctx.fetch=originalFetch;
    const profiles=[['fast','koboldcpp/qwen2.5-3b-instruct-q4_k_m'],['balanced','koboldcpp/Qwen3-4B-Instruct-2507-Q4_K_M.gguf'],['storytelling','koboldcpp/L3-8B-Stheno-v3.2-Q4_K_M']];
    assert(D.ferryFactIssue('The red parcel is locked in a steel cabinet behind Mira’s desk, accessible only with the ferry pass you hold. You need to go to the north pier.',0));
    assert(D.ferryFactIssue('Mira says the parcel is at the north pier. She hands you the ferry pass, its blue seal gleaming.',0));
    assert(D.ferryFactIssue('Joren says the red parcel was never delivered and burned at the loading dock two days ago.',3));
    assert(D.ferryFactIssue('The burly fisherman says the red parcel was sent with Finn to the mainland.',3));
    assert.equal(D.ferryFactIssue('Joren points to the red parcel. The label matches your description.',3),'');
    let first=null;
    for(const [key,id] of profiles){
        modelId=id;benchmarkPrompts=[];await D.run('localBenchmark');
        let report=D.report(),r=report.testRun.results.find(x=>x.id==='localBenchmark');
        assert.equal(r.metrics.model,ctx.localModelProfile(id).id,JSON.stringify(r));assert.equal(r.metrics.profile,key);assert.equal(r.metrics.passed,8,JSON.stringify(r.metrics));
        assert.equal(r.metrics.qualitySelfReview.scored,true);
        assert.equal(benchmarkPrompts.length,4);assert(benchmarkPrompts.every(x=>x.max===192&&x.temperature===.15));
        if(first)assert.equal(JSON.stringify(benchmarkPrompts),first);else first=JSON.stringify(benchmarkPrompts);
        assert(!JSON.stringify(report).includes('Mira points to the north pier'));
        assert.equal(JSON.stringify(fixture),frozen);
    }
    assert.equal(D.report().localModelComparison.records.length,3);
    const saved=storage.get('ellipsislm-local-model-bench-v2');
    assert(saved.includes('Mira points to the north pier'));
    // Restore independently of the most recent generic diagnostics report.
    vm.runInContext(source.replace('const Diagnostics =','const RestoredDiagnostics =')+'\nthis.D2=RestoredDiagnostics;',ctx);
    assert.equal(ctx.D2.report().localModelComparison.records.length,3);
    allocated=8192;modelId=profiles[1][1];await D.run('localBenchmark');assert.equal(D.report().testRun.results.find(x=>x.id==='localBenchmark').status,'pass');assert.equal(D.report().localModelComparison.records.length,4);assert(D.report().localModelComparison.records.some(x=>x.contextTokens===8192&&x.recall.status==='pass'));const savedWide=storage.get('ellipsislm-local-model-bench-v2');
    allocated=4096;modelId=profiles[1][1];swapAfter=1;
    await D.run('localBenchmark');assert.equal(D.report().testRun.results.find(x=>x.id==='localBenchmark').status,'fail');assert.equal(storage.get('ellipsislm-local-model-bench-v2'),savedWide);
    assert.equal(M.snapshot().diagnosticLock,false);
    console.log('PASS: all three profiles, fixed identical eight-turn comparison, speed and self-review metrics, storage across restarts, private story excluded, separate context results and mid-run model switch rejected.');
    for(const match of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi))if(match[1].trim())new vm.Script(match[1]);
    console.log('PASS: actual packaged inline JavaScript syntax and both diagnostics entry points.');
})().catch(e=>{console.error(e);process.exitCode=1;});
