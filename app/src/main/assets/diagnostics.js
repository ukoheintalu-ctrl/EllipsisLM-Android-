/* EllipsisLM 3.0: opt-in, local and explicitly requested free-cloud diagnostics.
 * No stories, prompts, response text, API keys, URLs, filenames, stack traces
 * or local identifiers are collected. Optional comparisons send only synthetic prompts and report the public selected model ID.
 */
const Diagnostics = (() => {
    'use strict';
    const VERSION='3.4-android', BASE='http://127.0.0.1:5001', KEY='ellipsislm-diagnostics-last-v1';
    const LOCAL_BENCH_KEY='ellipsislm-local-model-bench-v2', LOCAL_BENCH_SUITE='station-and-ferry-v2';
    let localBench={};
    try{const saved=JSON.parse(localStorage.getItem(LOCAL_BENCH_KEY)||'null');if(saved?.suite===LOCAL_BENCH_SUITE&&saved.records&&typeof saved.records==='object')localBench=saved.records;}catch{}
    const scriptNames=['index.html','android-free.js','mobile-edition.js','world-discovery.js','reader-flow.js','mobile-agents.js','generation-options.js','story-memory.js','reader-desk.js','diagnostics.js','pollinations-free.js','reading-screen.js','story-quality.js'];
    const agentNames=['turnAnalysis','stats','journal','knowledge','persona','choices','text','director','event','eventManual','visual','visualManual','casting','map','mapNpc','mapDetail'];
    const lengths=['normal','short','medium','long','novel'],styles=['normal','prose','roleplay'];
    const epoch=Date.now(),runtime={requests:[],errors:[],progression:[],images:[],contexts:[]};
    const now=()=>performance.now(),ms=n=>Math.max(0,Math.round(n)),wait=()=>new Promise(r=>setTimeout(r,0));
    const status=(state,detail,metrics={})=>({status:state,detail,metrics});
    const fail=(code)=>{const e=new Error('Diagnostic check failed');e.diagnosticCode=code;throw e;};
    const expect=(value,code)=>{if(!value)fail(code);};
    const abort=()=>new DOMException('Cancelled','AbortError');
    const checkAbort=signal=>{if(signal?.aborted)throw abort();};
    const safeEnum=(value,values,fallback='unknown')=>values.includes(value)?value:fallback;
    const finite=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
    const retain=(array,obj)=>{array.push(obj);if(array.length>80)array.shift();};
    const reason=e=>e?.httpStatus===429?'rate-limited':e?.httpStatus===401||e?.httpStatus===403?'authorization':e?.httpStatus===402?'quota-or-payment-required':e?.httpStatus?'http-'+e.httpStatus:e?.name==='AbortError'?'cancelled':e?.name==='TimeoutError'?'timeout':e?.name==='TypeError'?'network-or-runtime':e?.name==='QuotaExceededError'?'storage-quota':e?.diagnosticCode?'assertion':'error';
    const safeCodes=new Set(['agent-flags','analysis-dependencies','generation-rules','master-chance','length-limits','sentence-ending','complete-prefix','choice-count','choice-cleaning','narrator-perspective','repeated-opening','new-scene','memory-count','archive-lookup','search-lookup','private-exclusion','append-index','history-page','storage-roundtrip','ui-controls','encoding','live-empty','live-stream','model-list','retreat-contradiction','retreat-unresolved','retreat-outcome','retreat-obstacle','latest-action']);
    let modal=null,controller=null,last=null,running=false,serverContext=null,serverContextSource='unverified',activeLocalModel=null;
    const $=id=>modal?.querySelector('#ed-'+id);
    function state(){try{return StateManager.getState()||{};}catch{return {};}}
    function settings(){
        const active=state(),g=StateManager.data?.globalSettings||{},s={...g,...active};let profile='unknown',maxOutput=null,finish=null;
        const local=s.apiProvider==='koboldcpp'||(!active.apiProvider&&!!activeLocalModel);
        const configuredContext=local?(StoryQuality.contextValue(s.koboldcpp_context_size)||4096):null;
        const appContextCeiling=local?Math.max(1024,Math.min(32768,typeof StoryQuality!=='undefined'?(StoryQuality.contextValue(configuredContext)||4096):(configuredContext||4096))):null;
        const effectiveStoryContext=local?Math.min(appContextCeiling,(serverContextSource==='allocated'?serverContext:null)||4096):null;
        try{profile=safeEnum(MobileEdition.profile(),['fast','balanced','full']);const g=StateManager.data.globalSettings;maxOutput=finite(Number(g.readerMaxTokens||768));finish=g.finishStorySentences!==false;}catch{}
        return {localModel:activeLocalModel?.id||null,localModelProfile:activeLocalModel?.key||null,provider:safeEnum(local?'koboldcpp':s.apiProvider,['koboldcpp','openrouter','gemini','custom','lmstudio','nanogpt']),profile,responseLength:safeEnum(s.responseLength,lengths,'normal'),responseStyle:safeEnum(s.responseStyle,styles,'normal'),contextTokens:configuredContext,diagnosticContextTokens:serverContextSource==='allocated'?serverContext:null,appContextCeiling,serverContextVerified:serverContextSource==='allocated',serverContextTokens:serverContext,serverContextSource,effectiveStoryContext,maxStoryOutputTokens:maxOutput,finishSentences:finish,agents:typeof MobileAgents!=='undefined'?MobileAgents.flags(s):{},eventChance:GenerationOptions.chance(s.event_master_probability),visualChance:GenerationOptions.chance(s.visual_master_probability),activeHistoryMessages:Array.isArray(s.chat_history)?s.chat_history.length:0};
    }
    function device(){
        const ua=navigator.userAgent||'';
        return {androidVersion:ua.match(/Android\s+([\d.]+)/i)?.[1]||null,webViewMajor:ua.match(/(?:Chrome|Chromium)\/(\d+)/)?.[1]||null,nativeBridge:!!window.EllipsisNative,logicalProcessors:finite(navigator.hardwareConcurrency),approxDeviceMemoryGB:finite(navigator.deviceMemory),jsHeapUsedMB:finite(performance.memory?.usedJSHeapSize)!=null?Math.round(performance.memory.usedJSHeapSize/1048576):null,viewportWidth:finite(window.innerWidth),viewportHeight:finite(window.innerHeight),pixelRatio:finite(window.devicePixelRatio),indexedDB:typeof indexedDB!=='undefined'};
    }
    function observe(){
        // Only fixed classifications and allowlisted bundled script locations,
        // never actual error strings, raw stack traces, URLs or user filenames.
        const position=(file,line,column,stack)=>{
            let component=scriptNames.find(n=>typeof file==='string'&&(file===n||file.endsWith('/'+n)));
            if(!component&&typeof stack==='string'){
                const match=stack.slice(0,3000).match(/(?:\/|\b)(index\.html|android-free\.js|mobile-edition\.js|world-discovery\.js|reader-flow\.js|mobile-agents\.js|generation-options\.js|story-memory\.js|reader-desk\.js|diagnostics\.js|pollinations-free\.js|reading-screen\.js):(\d+):(\d+)/);
                if(match){component=match[1];line=Number(match[2]);column=Number(match[3]);}
            }
            return component?{component,line:finite(line),column:finite(column)}:{component:'unknown'};
        };
        window.addEventListener('error',e=>{
            const kind=e.error?safeEnum(e.error.name,['Error','TypeError','RangeError','ReferenceError','SyntaxError','QuotaExceededError','AbortError'],'other'):e.target===window?'javascript':'resource';
            const resource={};
            if(kind==='resource'){
                resource.resourceTag=safeEnum(String(e.target?.tagName||'').toUpperCase(),['LINK','SCRIPT','IMG','VIDEO','AUDIO','SOURCE','IFRAME'],'other');
                if(resource.resourceTag==='LINK')resource.resourceRel=safeEnum(String(e.target.rel||''),['stylesheet','preconnect','icon','preload','dns-prefetch'],'other');
                try{const u=new URL(e.target.src||e.target.href,window.location.href);resource.resourceOrigin=['blob:','data:'].includes(u.protocol)?'embedded':u.origin===window.location.origin||u.hostname==='appassets.androidplatform.net'?'local':['https:','http:'].includes(u.protocol)?'remote':'other';}catch{resource.resourceOrigin='unknown';}
            }
            retain(runtime.errors,{kind,seconds:Math.round((Date.now()-epoch)/1000),...position(e.filename,e.lineno,e.colno,e.error?.stack),...resource});
        },true);
        window.addEventListener('unhandledrejection',e=>{
            retain(runtime.errors,{kind:'unhandled-'+reason(e.reason),seconds:Math.round((Date.now()-epoch)/1000),...position(null,null,null,e.reason?.stack)});
        });
    }
    function recordRequest(data){
        // Called by the actual local scheduler at completion; strictly whitelist
        // fields so prompts and responses never enter the report.
        const n=v=>finite(v)===null?null:ms(v);
        retain(runtime.requests,{
            agent:safeEnum(data.agent,agentNames,'story'),
            outcome:safeEnum(data.outcome,['success','deferred','cancelled','timeout','network-or-runtime','error'],'error'),
            elapsedMs:n(data.elapsedMs),queueMs:n(data.queueMs),executionMs:n(data.executionMs),
            promptCharacters:n(data.promptCharacters),outputCharacters:n(data.outputCharacters),requestedMaxTokens:n(data.requestedMaxTokens)
        });
    }
    function recordContext(d){
        const numeric=n=>finite(n)===null?null:ms(n);
        retain(runtime.contexts,{contextTokens:numeric(d.contextTokens),promptTokens:numeric(d.promptTokens),source:safeEnum(d.source,['tokenizer','estimate']),reservedOutputTokens:numeric(d.reservedOutputTokens),templateReserve:numeric(d.templateReserve),promptCharacters:numeric(d.promptCharacters),sections:Object.fromEntries(['system','cast','context','lore','memory','history','anchor'].map(k=>[k,numeric(d.sections?.[k])]))});
    }
    function recordProgression(outcome,issue){
        const issues=['repeated-opening','player-voice','unrequested-action','shutdown-unresolved','reset-unresolved','retreat-unresolved','readiness-unresolved','continuity-contradiction','stream-timeout','transport-interrupted','recycled-scene','empty','incomplete','author-approved','underdeveloped','opening-unresolved','location-unresolved','location-contradiction','forbidden-action','other'];
        retain(runtime.progression,{outcome:safeEnum(outcome,['accepted','rejected','recovered','failed','salvaged','review','approved']),issue:issue?safeEnum(issue,issues):null,seconds:Math.round((Date.now()-epoch)/1000)});
    }
    function recordImage(data){
        retain(runtime.images,{provider:safeEnum(data.provider,['pollinations']),outcome:safeEnum(data.outcome,['success','rate-limited','timeout','network','provider-error','invalid-image','error']),elapsedMs:finite(data.elapsedMs)===null?null:ms(data.elapsedMs),width:finite(data.width),height:finite(data.height),bytes:finite(data.bytes),mime:safeEnum(data.mime,['image/jpeg','image/png','image/webp'])});
    }
    function resultSummary(report){
        const counts={pass:0,warn:0,fail:0,skip:0,cancelled:0};
        for(const row of report?.results||[])if(row.status in counts)counts[row.status]++;
        return counts;
    }
    function persist(){
        try{localStorage.setItem(KEY,JSON.stringify({report:last}));}catch{/* Export still works in memory. */}
    }
    function restore(){
        try{
            const saved=JSON.parse(localStorage.getItem(KEY)||'null');
            if(saved?.report?.schema===1&&saved.report.appVersion===VERSION&&Array.isArray(saved.report.results)){
                last=saved.report;if(last.state==='running'){last.state='interrupted';for(const id of last.requested||[])if(!last.results.some(r=>r.id===id))last.results.push({id,title:names[id]||id,durationMs:0,...status('fail','Interrupted by app restart before this check ran.')});}
            }
            if(last?.state==='interrupted')persist();
        }catch{}
    }
    function report(){
        return {schema:1,appVersion:VERSION,exportedAt:new Date().toISOString(),testRun:last,localModelComparison:{suite:LOCAL_BENCH_SUITE,records:benchmarkReports()},currentDevice:device(),currentSettings:settings(),runtimeSinceWebViewOpen:{requestTimings:runtime.requests.slice(),contextUsage:runtime.contexts.slice(),errorCategories:runtime.errors.slice(),progression:runtime.progression.slice(),imageRequests:runtime.images.slice(),scheduler:MobileAgents.snapshot()},limitations:['Live tests are synthetic and do not alter your story. The endurance run stores its original synthetic transcript in a separate diagnostic IndexedDB; exports include only aggregate metrics. The quality rubric is model-based and heuristic, not a comparison or reconstruction of published books.','Million-word stress uses isolated memory; storage smoke uses a separate database.','Fullscreen checks actual Android system-bar visibility and inset geometry. Layout, composer, rotation and offline checks exercise WebView fixtures and bundled assets, not physical keyboard, Android radio switches or physical rotation/resume.','Image checks decode a bundled fixture; actual free-provider image requests are measured separately, not generated by diagnostics.','Local model comparison uses two fixed original scenarios, an identical 4096-token context allocation, 192-token generation cap, temperature 0.15 and the same validators. Each model follows its own generated history. The model reviews its own synthetic excerpt; self-ratings are not independent literary scores. Synthetic samples stay on-device and are excluded from report exports.','No native system logs, temperature, battery drain or total RAM are captured.']};
    }
    function checkUi(){
        const ids=['chat-window','chat-input','primary-action-btn','regen-btn','response-options-container','mobile-menu','diagnostics-menu','story-library-modal','graphite-reader-rail','reader-desk-trigger','settings-modal','dm-inbox-btn','reading-fullscreen-button'];
        const missing=ids.filter(id=>document.querySelectorAll('#'+id).length===0),duplicate=ids.filter(id=>document.querySelectorAll('#'+id).length>1);
        const template=document.querySelectorAll('#settings-templates [data-diagnostics-settings]').length;
        const live=document.querySelectorAll('#diagnostics-settings').length;
        if(!template)missing.push('diagnostics-settings-template');if(template>1)duplicate.push('diagnostics-settings-template');if(live>1)duplicate.push('diagnostics-settings');
        if(document.getElementById?.('settings-content-container')?.querySelector('[data-diagnostics-settings]')&&live!==1)missing.push('diagnostics-settings-live');
        return status(missing.length||duplicate.length?'fail':'pass',missing.length||duplicate.length?'Missing: '+(missing.join(', ')||'none')+'; duplicate: '+(duplicate.join(', ')||'none'):'Required controls and story anchors are present.',{controls:ids.length+1,missing,duplicate});
    }
    function domFixture(fn){
        if(!document.createElement||!document.body)return status('warn','No rendered WebView DOM in this test environment.');
        const root=document.createElement('div');root.style.cssText='position:fixed;left:-10000px;top:0;width:320px;visibility:hidden;pointer-events:none;contain:layout;';
        document.body.append(root);try{return fn(root);}finally{root.remove();}
    }
    function checkLayout(){return domFixture(root=>{
        root.innerHTML='<div style="width:100%;height:100px;overflow:auto"><div style="height:600px">Synthetic story</div></div>';
        const box=root.firstElementChild;box.scrollTop=180;
        const valid=box.scrollTop>0&&box.scrollHeight>box.clientHeight&&box.clientWidth<=320&&!!document.getElementById('chat-window');
        return status(valid?'pass':'fail','WebView story anchor and isolated scroll geometry exercised.',{scrollHeight:box.scrollHeight,scrollTop:box.scrollTop,viewport:window.innerWidth});
    });}
    function checkComposer(){return domFixture(root=>{
        root.innerHTML='<form><textarea aria-label="Test message"></textarea><button type="submit" disabled>Send</button></form>';
        const input=root.querySelector('textarea'),button=root.querySelector('button'),form=root.querySelector('form');let sent='';
        input.addEventListener('input',()=>{button.disabled=!input.value.trim();});form.addEventListener('submit',e=>{e.preventDefault();sent=input.value;});
        input.value='Synthetic action';input.dispatchEvent(new Event('input',{bubbles:true}));button.click();
        const actual=document.getElementById('chat-input'),send=document.getElementById('primary-action-btn'),ok=!!actual&&!!send&&!button.disabled&&sent==='Synthetic action';
        return status(ok?'pass':'fail','Composer anchors, input event and submit exercised in an isolated form; native keyboard not simulated.');
    });}
    function checkChoiceInteraction(){return domFixture(root=>{
        const actions=[],fixture={container:root,onAction:a=>actions.push(a)},options=['Open the door.','Check the key.','Call the guard.','Wait nearby.'].map(prompt=>({prompt}));
        ReaderFlow.renderChoices({},'diagnostic',options,'Synthetic choices',fixture);root.querySelector('.reader-choice-card').click();root.querySelector('.reader-custom-toggle').click();
        const input=root.querySelector('textarea');input.value='Write my own action.';ReaderFlow.renderChoices({},'diagnostic',options,'Refreshed',fixture);
        const retained=input===root.querySelector('textarea')&&input.value==='Write my own action.';
        root.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
        const count=root.querySelectorAll('.reader-choice-card').length,choicesOK=count===4&&retained&&actions.join('|')==='Open the door.|Write my own action.';
        let accepted='',retried=false;
        ReaderFlow.renderReview(root,'Synthetic draft.',{accept:t=>accepted=t,retry:()=>retried=true});
        const draft=root.querySelector('textarea'),controls=root.querySelectorAll('button');draft.value='Edited draft.';draft.dispatchEvent(new Event('input',{bubbles:true}));controls[1].click();controls[0].click();
        const ok=choicesOK&&accepted==='Edited draft.'&&retried;
        return status(ok?'pass':'fail','Production choice renderer, custom action, retained draft, editable recovery and retry exercised without sending a real turn.',{choices:count,draftRetained:retained,reviewAccept:accepted==='Edited draft.',reviewRetry:retried});
    });}
    async function checkSavedStory(signal){
        checkAbort(signal);const s=state();
        if(!s.narrativeId||typeof DBService==='undefined')return status('warn','No active saved narrative; isolated database roundtrip is tested separately.');
        const saved=await DBService.getNarrative(s.narrativeId);checkAbort(signal);
        return status(saved?'pass':'fail',saved?'Active saved narrative can be read from storage without reopening or changing it.':'Active narrative could not be read from storage.');
    }
    async function checkFullscreen(signal){
        checkAbort(signal);
        if(!window.EllipsisNative||!window.ReadingScreen)return status('warn','Native fullscreen requires the installed Android app.');
        const screen=window.ReadingScreen,initial=await screen.layout(),original=!!initial.fullscreen;
        const read=async(enabled)=>{
            checkAbort(signal);
            if(!await screen.set(enabled))throw Error('Reading mode could not be changed');
            let d=null;
            // Wait for Android's actual insets/layout animation, not an assumed state.
            for(let attempt=0;attempt<15;attempt++){
                checkAbort(signal);await new Promise(r=>setTimeout(r,120));d=await screen.layout();
                if(d.fullscreen===enabled&&(!d.nativeInsets||(d.statusVisible===!enabled&&d.contentTopPx>=(enabled?d.cutoutTopPx:d.safeTopPx)&&d.topPaddingPx===(enabled?d.cutoutTopPx:d.safeTopPx))))break;
            }
            return d;
        };
        try{
            const normal=await read(false),full=await read(true),restored=await read(false);
            if(!normal.nativeInsets)return status(full.fullscreen===true&&restored.fullscreen===false?'warn':'fail','Native mode toggled; Android below API 30 cannot report the modern inset measurements.');
            const ok=normal.statusVisible===true&&!full.statusVisible&&restored.statusVisible===true&&
                normal.contentTopPx>=normal.safeTopPx&&full.contentTopPx>=full.cutoutTopPx&&
                full.topPaddingPx===full.cutoutTopPx&&restored.contentTopPx>=restored.safeTopPx&&full.fullscreen&&!restored.fullscreen;
            return status(ok?'pass':'fail','Actual Android status bar visibility, safe content top and restored reading viewport measured.',{normalStatusVisible:normal.statusVisible,fullscreenStatusVisible:full.statusVisible,restoredStatusVisible:restored.statusVisible,normalTopPx:normal.contentTopPx,fullscreenTopPx:full.contentTopPx,restoredTopPx:restored.contentTopPx,normalHeightPx:normal.contentHeightPx,fullscreenHeightPx:full.contentHeightPx,safeTopPx:normal.safeTopPx,cutoutTopPx:full.cutoutTopPx});
        }finally{await screen.set(original);}
    }
    async function checkRotation(signal){
        if(!document.createElement||!document.body)return status('warn','No rendered WebView DOM in this test environment.');
        const measured=[];
        for(const width of [320,411,720,320]){
            checkAbort(signal);
            const frame=document.createElement('iframe');frame.setAttribute('aria-hidden','true');frame.tabIndex=-1;
            frame.style.cssText='position:fixed;left:0;top:0;opacity:0;pointer-events:none;z-index:-1;border:0;height:100px;';
            for(const prop of ['width','min-width','max-width'])frame.style.setProperty(prop,width+'px','important');
            try{
                await timed(signal,5000,sg=>new Promise((resolve,reject)=>{
                    const cancel=()=>reject(abort());sg.addEventListener('abort',cancel,{once:true});
                    frame.onload=()=>{sg.removeEventListener('abort',cancel);resolve();};
                    frame.srcdoc='<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>html,body{margin:0;width:100%;overflow:hidden}textarea{box-sizing:border-box;width:100%;min-width:0;display:block}</style><textarea aria-label="Test composer"></textarea>';
                    document.body.append(frame);
                }));
                await new Promise(r=>setTimeout(r,40));checkAbort(signal);
                measured.push({requested:width,frame:Math.round(frame.getBoundingClientRect().width),viewport:frame.contentWindow?.innerWidth??null,composer:frame.contentDocument?.querySelector('textarea')?.clientWidth??null});
            }finally{frame.remove();}
        }
        const ok=measured.every(v=>Math.abs(v.frame-v.requested)<=2&&v.viewport!==null&&Math.abs(v.viewport-v.requested)<=2&&v.composer!==null&&Math.abs(v.composer-v.requested)<=8);
        return status(ok?'pass':'fail','Separate WebView viewports checked for portrait/landscape/reflow; physical Android rotation and resume are not triggered.',{portraitWidth:measured[0].viewport,landscapeWidth:measured[2].viewport,returnedWidth:measured[3].viewport,measurements:measured});
    }
    async function checkImagePipeline(signal){
        checkAbort(signal);
        if(typeof createImageBitmap!=='function'||typeof atob!=='function')return status('warn','Image decoder is unavailable in this test environment.');
        const bytes=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0));
        const bitmap=await createImageBitmap(new Blob([bytes],{type:'image/png'}));const valid=bitmap.width===1&&bitmap.height===1;bitmap.close();checkAbort(signal);
        const recent=runtime.images.at(-1);
        return status(!valid?'fail':recent&&recent.outcome!=='success'?'warn':'pass','Local image decoding checked. '+(recent?'Most recent actual free image request: '+recent.outcome+'.':'No actual image request recorded in this session; no external request was made by diagnostics.'),{decoded:valid,lastImageOutcome:recent?.outcome||null,lastImageMs:recent?.elapsedMs??null});
    }
    async function checkOffline(signal){
        if(!document.createElement)return status('warn','Bundled asset fetch requires the actual WebView.');
        const results=await Promise.all(['reader-flow.js','story-memory.js','diagnostics.css','reading-screen.js','story-quality.js'].map(async name=>{try{const r=await timed(signal,8000,sg=>fetch('./'+name,{signal:sg}));return r.ok;}catch{checkAbort(signal);return false;}}));
        return status(results.every(Boolean)?'pass':'fail','Bundled assets fetched locally; the live loopback checks independently verify local inference. Android network radios were not changed.',{bundledAssets:results.filter(Boolean).length,expectedAssets:5});
    }
    async function checkScheduler(signal){
        checkAbort(signal);
        const q=Object.assign(Object.create(MobileAgents),{queue:[],periodic:new Map(),periodicRunning:new Set(),busy:false,active:null,scheduled:false,timer:null,holdUntil:0,diagnosticPending:false,diagnosticLock:false,deferredCount:0,storyActive:()=>false,current:()=>true,key:()=> 'synthetic',recordTiming:()=>{}});
        const order=[];let first=true,started;
        const beginning=new Promise(r=>started=r);
        const api={callAI(prompt,json,sg){order.push(prompt);if(prompt==='background'&&first){first=false;started();return new Promise((resolve,reject)=>sg.addEventListener('abort',()=>reject(abort()),{once:true}));}return Promise.resolve(prompt);}};
        let release,background,story,choice;const ctrl=new AbortController(),cancel=()=>ctrl.abort();signal?.addEventListener('abort',cancel,{once:true});
        try{
            background=q.dispatch(api,'background',false,ctrl.signal,true,{mobileAgent:'knowledge'});background.catch(()=>{});
            await beginning;checkAbort(signal);
            choice=q.dispatch(api,'choice',false,ctrl.signal,true,{mobileAgent:'choices'});choice.catch(()=>{});
            story=q.dispatch(api,'story',false,ctrl.signal,false,{});story.catch(()=>{});
            await Promise.all([story,choice]);release=await q.reserveDiagnostics(ctrl.signal);
            const reserved=q.diagnosticLock&&q.deferredCount===1&&order.join(',')==='background,story,choice';
            release();release=null;q.holdUntil=0;q.schedule();await background;
            const valid=reserved&&order.join(',')==='background,story,choice,background'&&MobileAgents.compactText('a'.repeat(10000),2400).length<=2400;
            return status(valid?'pass':'fail','Isolated scheduler ran an active optional job, preempted it for story and choice requests, reserved diagnostics, and then resumed the deferred job.',{deferred:q.deferredCount,requestStarts:order.length,priorityOrderCorrect:valid});
        }finally{release?.();ctrl.abort();signal?.removeEventListener('abort',cancel);}
    }
    function checkAgents(){
        const keys=['enableAnalysis','enableStats','enableJournal','enableAutoStaticKnowledge','enableLivingPersona','enableResponseOptions','enableTextMode','swarmMode'];
        const names=['analysis','stats','journal','knowledge','persona','choices','text','director'];let configurations=0;
        for(let mask=0;mask<256;mask++){
            const s=Object.fromEntries(keys.map((k,i)=>[k,!!(mask&(1<<i))]));
            const flags=MobileAgents.flags(s);
            expect(names.every((n,i)=>flags[n]===s[keys[i]]&&MobileAgents.enabled(s,n)===s[keys[i]]),'agent-flags');
            expect(MobileAgents.enabled(s,'turnAnalysis')===(s.enableAnalysis||s.enableStats||s.enableJournal),'analysis-dependencies');
            for(const len of lengths)for(const style of styles){
                const config={...s,responseLength:len,responseStyle:style};
                expect(GenerationOptions.length(config)===len&&GenerationOptions.style(config)===style&&!!GenerationOptions.lengthRule(config)&&!!GenerationOptions.styleRule(config),'generation-rules');
                configurations++;
            }
        }
        expect(!GenerationOptions.roll(0,()=>0)&&GenerationOptions.roll(100,()=>.999)&&GenerationOptions.roll(20,()=>.19)&&!GenerationOptions.roll(20,()=>.21),'master-chance');
        const text='First. Second. Third. Fourth. Fifth. Sixth. Seventh.';
        expect(GenerationOptions.limit(text,{responseLength:'short'})==='First. Second.'&&GenerationOptions.limit(text,{responseLength:'medium'}).endsWith('Sixth.'),'length-limits');
        const budgetSettings={koboldcpp_context_size:4096};
        const budgets=Object.fromEntries(lengths.map(responseLength=>[responseLength,ReaderFlow.storyBudget({...budgetSettings,responseLength})]));
        expect(Object.values(budgets).every(v=>Number.isFinite(v)&&v>=64&&v<=Math.floor(4096*.28)),'length-limits');
        return status('pass','All agent on/off combinations and length/style rules passed. Token budgets checked for the current performance profile.',{agentCombinations:256,generationCombinations:configurations,outputBudgets:budgets});
    }
    function checkContext(){
        const config=settings();
        if(config.provider!=='koboldcpp')return status(serverContextSource==='allocated'?'pass':'warn','Diagnostic connects to local KoboldCPP independently of the active story provider.',{serverContextTokens:serverContext,serverContextVerified:serverContextSource==='allocated'});
        if(!state().apiProvider&&serverContextSource==='allocated')return status('pass','Local diagnostic capacity verified; no active story provider to compare.',{serverContextTokens:serverContext,diagnosticContextTokens:serverContext,configuredContextTokens:config.contextTokens});
        const actual=config.contextTokens,ceiling=config.appContextCeiling;
        const metrics={configuredContextTokens:actual,appContextCeiling:ceiling,effectiveStoryContext:config.effectiveStoryContext,serverContextVerified:serverContextSource==='allocated',serverContextTokens:serverContext,serverContextSource};
        if(!Number.isInteger(actual)||actual<1024)return status('fail','Invalid context setting; enter at least 1024 tokens (for example 4096).',metrics);
        if(actual!==null&&actual>config.effectiveStoryContext)return status('warn','Configured context is above the effective context. '+(serverContext===null?'Server capacity could not be verified; using a conservative 4096-token ceiling.':'Using the detected server/app ceiling. Match the app setting to the launcher.'),metrics);
        return status(serverContextSource!=='allocated'?'warn':'pass',serverContextSource!=='allocated'?'Configured context is within the app ceiling, but the running server context could not be verified.':'Configured context is within the detected server and app ceilings.',metrics);
    }
    function checkText(){
        expect(ReaderFlow.complete('The door opened. [STATE:open]')&&!ReaderFlow.complete('The door began to')&&!ReaderFlow.complete('He met Dr.'),'sentence-ending');
        expect(ReaderFlow.completePrefix('The door opened. Then the light')==='The door opened.','complete-prefix');
        expect(UTILITY.repairTextEncoding('Hearthstone Inn â€” a room.')==='Hearthstone Inn — a room.','encoding');
        return status('pass','Complete endings, truncated-sentence recovery and UTF-8 repair passed.');
    }
    function checkChoices(){
        const raw=JSON.stringify(['1. **Open the door.** – *A cautious approach.*','Look through the window.','Open the door.','Get the lantern.','Ask the guard.']);
        const options=ReaderFlow.parseChoices(raw);
        expect(ReaderFlow.diversifyChoices([{prompt:'Scan the haze.'},{prompt:'Observe the light.'},{prompt:'Ask the guide.'},{prompt:'Step back.'}]).length===3,'choice-diversity');
        expect(options.length===4,'choice-count');
        expect(options[0].prompt==='Open the door.'&&options.every(v=>Object.keys(v).join(',')==='prompt'&&!/\*|cautious approach/i.test(v.prompt)),'choice-cleaning');
        const fixture={apiProvider:'koboldcpp',koboldcpp_context_size:53248,characters:[{id:'p',name:'Traveler',is_user:true}],chat_history:[msg('p','Just checked the ticket.',{character_id:'p'}),msg('private','PRIVATE_FIXTURE',{exclusive_to_char_id:'p'})],reader_pins:'The bronze key is important.'};
        const prompt=StoryMemory.compactChoicePrompt(fixture,{content:'The gate opens. UNIQUE_SCENE_END.'});
        expect(prompt.length<=2300&&prompt.split('UNIQUE_SCENE_END').length===2&&prompt.includes('Just checked the ticket')&&prompt.includes('The bronze key')&&!prompt.includes('PRIVATE_FIXTURE'),'choice-cleaning');
        return status('pass','Four distinct action-only choices; compact local prompt includes the scene once, recent actions and pinned facts.',{compactFixturePromptCharacters:prompt.length,defaultPromptCeilingCharacters:2300});
    }
    function msg(id,content,extra={}){return {id,type:'chat',character_id:'diag-narrator',content,...extra};}
    function isolatedMemory(){return Object.assign(Object.create(StoryMemory),{archiveCache:new Map(),identityCache:new WeakMap(),cache:new Map(),historyPage:null});}
    function checkProgression(){
        const m=isolatedMemory(),player={id:'diag-player',is_user:true},narrator={id:'diag-narrator',name:'Narrator',is_narrator:true};
        const opening='The lantern illuminated the old station platform as the evening train disappeared.';
        const h=[msg('intro',opening),msg('choice','Inspect the platform ticket.',{character_id:player.id})];
        const meta=m.meta({charToAct:narrator},{characters:[player,narrator],responseStyle:'prose'},h);
        expect(m.invalidTurn(opening,meta)==='repeated the opening or earlier narration','repeated-opening');
        expect(m.invalidTurn('I examine my own pocket and I decide to leave.',meta)==='narrated as the player instead of the narrator','narrator-perspective');
        expect(!m.invalidTurn('The conductor returns, holding a ticket stamped with tomorrow’s date.',meta),'new-scene');
        const shutdown=m.meta({charToAct:narrator},{characters:[player,narrator]},[msg('intro','The terminal is online.'),msg('action','Switch off the terminal.',{character_id:player.id})]);
        expect(!!m.invalidTurn('You initiated a full diagnostic sweep. The terminal hummed.',shutdown),'new-scene');
        expect(!m.invalidTurn('The terminal went dark. A mechanical latch clicked open.',shutdown),'new-scene');
        const scan=m.meta({charToAct:narrator},{characters:[player,narrator]},[msg('intro','The chart display is active.'),msg('action','Scan the map, quickly.',{character_id:player.id})]);
        expect(!m.invalidTurn('You scan the map, revealing an open passage to the north. The chart marks a hidden stairway.',scan),'new-scene');
        expect(!m.invalidTurn('You open the map. A new passage is marked in blue.',scan),'new-scene');
        expect(!!m.invalidTurn('You walk into the next room. The map is on the wall.',scan),'new-scene');
        const escape=m.meta({charToAct:narrator},{characters:[player,narrator],apiProvider:'koboldcpp',responseLength:'long'},[msg('intro','The cavern pulses. The interface offers another scan.'),msg('a','Ignore it and run away from the cavern.',{character_id:player.id})]);
        expect(!!m.invalidTurn('The glow deepens. You’ve just initiated another scan of the cavern.',escape),'retreat-contradiction');
        expect(!!m.invalidTurn('The pulse intensifies, a strange echo of the old signal.',escape),'retreat-unresolved');
        expect(!m.invalidTurn('You run away from the cavern. The glow recedes behind you.',escape),'retreat-outcome');
        expect(!m.invalidTurn('Your attempted retreat is blocked by a falling gate. The exit is sealed.',escape),'retreat-obstacle');
        expect(m.render(escape,512).text.includes('Ignore it and run away from the cavern.'),'latest-action');
        const npc={id:'npc',name:'Mira',is_active:true},noMove=[msg('intro','Mira waits by a closed box.'),msg('a','Watch the figure.',{character_id:player.id})];
        const npcMeta=m.meta({charToAct:npc},{characters:[player,npc,narrator]},noMove);
        expect(!!m.invalidTurn('You follow the figure into a different building.',npcMeta),'npc-player-takeover');
        expect(!m.invalidTurn('I wait at the door, watching the figure leave.',npcMeta),'npc-player-takeover');
        expect(StoryQuality.routeSpeaker([narrator,npc],'Ask Mira about the box.')===npc&&StoryQuality.routeSpeaker([narrator,npc],'Inspect the box.')===narrator,'speaker-routing');
        const open=m.meta({charToAct:narrator},{characters:[player,narrator]},[msg('intro','The box has a brass latch.'),msg('a','Open the box cautiously.',{character_id:player.id})]);
        expect(!!m.invalidTurn('The air hums with mysterious energy. The shadows grow deeper.',open),'opening-outcome');
        expect(!m.invalidTurn('The lid opens, revealing a folded letter.',open),'opening-outcome');
        return status('pass','Repeated intros, ignored retreat, NPC player takeover and unresolved opening detected. Actual escape, concrete obstacles, speaker routing and legitimate map scans accepted.');
    }
    async function checkMemory(full,signal,notify){
        const history=[],count=full?5000:150,m=isolatedMemory(),player={id:'diag-player',is_user:true};
        const filler=Array.from({length:200},(_,i)=>'word'+i).join(' ');
        const t=now();
        for(let i=0;i<count;i++){
            history.push(msg('fixture-'+i,'Scene '+i+'. '+(i===13?'The ancient bronze compass belongs to the lighthouse keeper. ':'')+filler));
            if(i%200===0){checkAbort(signal);await wait();}
        }
        history.push(msg('fixture-private','PrivateNeedle',{exclusive_to_char_id:player.id}),msg('fixture-hidden','PrivateNeedle',{isHidden:true}),msg('fixture-dm','PrivateNeedle',{type:'dm'}));
        const totals=ReaderDesk.count(history);
        expect(totals.words>=count*200&&totals.messages===count,'memory-count');
        checkAbort(signal);notify?.('Building synthetic memory index…');await wait();
        const indexStart=now(),meta={id:'diagnostic',storyId:'diagnostic',history,player};
        const snapshot=m.snapshot('diagnostic',history,player);
        expect(snapshot.messageCount===count,'memory-count');
        const found=m.searchArchive(meta,new Set(['compass','lighthouse']),new Set());
        const indexMs=ms(now()-indexStart);
        expect(found.some(x=>x.index===13),'archive-lookup');
        checkAbort(signal);notify?.('Searching earlier scenes and checking privacy…');await wait();
        const searchStart=now(),hits=await ReaderDesk.search(history,'ancient bronze compass',history.length,()=>!signal?.aborted);
        checkAbort(signal);
        expect(hits?.hits.length===1&&hits.hits[0].index===13,'search-lookup');
        const secret=await ReaderDesk.search(history,'PrivateNeedle',history.length,()=>!signal?.aborted);
        checkAbort(signal);expect(secret?.hits.length===0,'private-exclusion');
        const page=m.page({id:'diagnostic',narrativeId:'diagnostic',chat_history:history});
        expect(page.end-page.start===m.pageSize&&page.total===history.length,'history-page');
        checkAbort(signal);notify?.('Checking incremental continuation…');await wait();
        const appendStart=now(),next=[...history,msg('new','A new event changes the compass bearing.')];
        const nextMeta={id:'diagnostic',storyId:'diagnostic',history:next,player};
        expect(m.archiveIndex(nextMeta).entries.length===count+1&&m.snapshot('diagnostic',next,player,{},snapshot).messageCount===count+1,'append-index');
        return status('pass','Historical search, private-message exclusion, page boundaries and appended story continuation passed in isolated memory.',{words:totals.words,messages:totals.messages,indexMs,searchMs:ms(appendStart-searchStart),appendMs:ms(now()-appendStart),totalMs:ms(now()-t)});
    }
    function checkStorage(signal){
        checkAbort(signal);
        if(typeof indexedDB==='undefined')return Promise.resolve(status('warn','IndexedDB is unavailable in this WebView.'));
        const name='EllipsisLM-Diagnostics-Scratch-v1';
        return new Promise((resolve,reject)=>{
            let db,finished=false;
            const cleanup=()=>{try{db?.close();indexedDB.deleteDatabase(name);}catch{}};
            const finish=(err,result)=>{if(finished)return;finished=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);cleanup();err?reject(err):resolve(result);};
            const cancel=()=>finish(abort());
            const timer=setTimeout(()=>finish(new DOMException('Timed out','TimeoutError')),8000);
            signal?.addEventListener('abort',cancel,{once:true});
            const opening=indexedDB.open(name,1);
            opening.onupgradeneeded=()=>{if(!opening.result.objectStoreNames.contains('probe'))opening.result.createObjectStore('probe');};
            opening.onerror=()=>finish(opening.error||new Error());
            opening.onblocked=()=>finish(new Error());
            opening.onsuccess=()=>{
                db=opening.result;if(finished){cleanup();return;}
                try{
                    const fixture={marker:'synthetic-diagnostic',count:42};
                    const tx=db.transaction('probe','readwrite');
                    tx.objectStore('probe').put(fixture,'fixture');
                    const onError=t=>{t.onerror=()=>finish(t.error||new Error());t.onabort=()=>finish(t.error||new Error());};
                    onError(tx);
                    tx.oncomplete=()=>{
                        if(finished)return;
                        try{
                            const verify=db.transaction('probe','readwrite'),store=verify.objectStore('probe');
                            const read=store.get('fixture');let valid=false;
                            read.onsuccess=()=>{valid=read.result?.marker===fixture.marker&&read.result?.count===42;store.delete('fixture');};
                            onError(verify);
                            verify.oncomplete=()=>valid?finish(null,status('pass','Synthetic record committed, read and removed in a separate diagnostic database.')):finish(Object.assign(new Error(),{diagnosticCode:'storage-roundtrip'}));
                        }catch(e){finish(e);}
                    };
                }catch(e){finish(e);}
            };
        });
    }
    async function timed(signal,duration,fn){
        checkAbort(signal);
        const child=new AbortController();let timedOut=false;
        const cancel=()=>child.abort();
        signal?.addEventListener('abort',cancel,{once:true});
        const timer=setTimeout(()=>{timedOut=true;child.abort();},duration);
        try{return await fn(child.signal);}catch(e){if(timedOut&&!signal?.aborted)throw new DOMException('Timed out','TimeoutError');throw e;}
        finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
    }
    async function connect(signal){
        const start=now();
        activeLocalModel=null;serverContext=null;serverContextSource='unverified';
        const model=await timed(signal,8000,sg=>AndroidFree.verifyLocalModel(sg));
        activeLocalModel=AndroidFree.localModelProfile(model);
        if(!activeLocalModel)fail('model-list');
        const probe=await MobileAgents.probeContext({koboldcpp_url:BASE},signal);
        serverContext=probe.value;serverContextSource=probe.source;
        return {model,result:status('pass',activeLocalModel.name+' verified by KoboldCPP.',{latencyMs:ms(now()-start),models:1,localModel:activeLocalModel.id,localModelProfile:activeLocalModel.key,serverContextTokens:serverContext})};
    }

    async function generate(model,prompt,max,signal,fetcher=fetch,onProgress=null,transport=null){
        const start=now();
        return timed(signal,transport?.contextTokens>=8192?Math.min(600000,Math.max(180000,transport.contextTokens*18)):Math.max(100000,Math.min(300000,max*125)),async sg=>{
            const remote=transport?.provider==='openrouter';
            if(transport?.provider==='local-benchmark'){
                const actual=AndroidFree.localModelProfile(await AndroidFree.verifyLocalModel(sg));
                if(actual?.id!==transport.expectedId)throw Object.assign(new Error('Model changed during benchmark. Rerun after switching.'),{name:'BenchmarkModelChanged'});
                if(transport.contextTokens){const probe=await MobileAgents.probeContext({koboldcpp_url:BASE},sg);if(probe.source!=='allocated'||probe.value!==transport.contextTokens)throw Object.assign(new Error('Context changed during benchmark.'),{name:'BenchmarkModelChanged'});}
            }
            if(remote&&!transport.key)throw Error('OpenRouter API key required');
            const res=await fetcher(remote?'https://openrouter.ai/api/v1/chat/completions':BASE+'/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',...(remote?{Authorization:'Bearer '+transport.key}:{})},body:JSON.stringify({model,messages:[{role:'user',content:prompt}],temperature:.15,max_tokens:max,...(remote?{provider:{allow_fallbacks:true,max_price:{prompt:0,completion:0}}}:{max_completion_tokens:max}),stream:true}),signal:sg,redirect:'error'});
            if(!res.ok)throw Object.assign(new Error(),{httpStatus:res.status});
            let text='',first=null,finish='unknown',usage=null,ended=false,stream=false,reasoningChars=0,lastProgress=0;
            const consume=packet=>{
                if(packet?.error)throw Object.assign(new Error('Model stream error'),{diagnosticCode:'live-stream',httpStatus:Number(packet.error.code)||undefined});
                const choice=packet?.choices?.[0]||{},delta=choice.delta||choice.message||{};
                const chunk=typeof delta.content==='string'?delta.content:'',reasoning=typeof delta.reasoning_content==='string'?delta.reasoning_content:'';
                if(chunk||reasoning){if(first===null)first=now();text+=chunk;reasoningChars+=reasoning.length;if(onProgress&&now()-lastProgress>=1000){lastProgress=now();onProgress(text.length,ms(lastProgress-start));}}
                if(choice.finish_reason)finish=safeEnum(choice.finish_reason,['stop','length','content_filter','tool_calls','eos_token','cancelled']);
                if(finite(packet?.usage?.completion_tokens)!=null)usage=packet.usage.completion_tokens;
                if(text.length+reasoningChars>100000)fail('live-stream');
            };
            if(res.headers.get('content-type')?.includes('text/event-stream')&&res.body?.getReader){
                stream=true;const reader=res.body.getReader(),decoder=new TextDecoder();let buffer='';
                const line=l=>{const s=l.trim();if(s==='data: [DONE]'||s==='data:[DONE]'){ended=true;return;}if(s.startsWith('data:')){try{consume(JSON.parse(s.slice(5).trim()));}catch(e){if(e?.diagnosticCode)throw e;}}};
                try{
                    while(true){checkAbort(sg);const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const lines=buffer.split(/\r?\n/);buffer=lines.pop()||'';for(const l of lines)line(l);if(buffer.length>200000)fail('live-stream');}
                    buffer+=decoder.decode();if(buffer.trim())line(buffer);
                }catch(e){try{await reader.cancel();}catch{}throw e;}finally{try{reader.releaseLock();}catch{}}
            }else{consume(await res.json());ended=true;}
            expect(text.trim(),'live-empty');
            const totalMs=ms(now()-start);
            return {text,metrics:{streamed:stream,streamFinished:ended||finish!=='unknown',firstOutputMs:first===null||!stream?null:ms(first-start),totalMs,outputCharacters:text.length,reasoningCharacters:reasoningChars,completionTokens:usage,tokenCountSource:usage===null?'unavailable':'server-usage',tokensPerSecond:usage!==null&&totalMs>0?Math.round(usage*10000/totalMs)/10:null,generationTokensPerSecond:usage!==null&&usage>1&&first!==null&&totalMs>first-start?Math.round((usage-1)*10000/(totalMs-(first-start)))/10:null,charactersPerSecond:totalMs>0?Math.round(text.length*1000/totalMs):null,finishReason:finish}};
        });
    }
    async function countTokens(output,signal){
        if(output.metrics.completionTokens!==null||output.metrics.reasoningCharacters)return;
        try{
            const body=await timed(signal,6000,async sg=>{
                const res=await fetch(BASE+'/api/extra/tokencount',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:output.text}),signal:sg});
                if(!res.ok)throw new Error();return res.json();
            });
            const n=finite(body.value)??finite(body.count)??finite(body.token_count);
            if(n!==null&&Number.isInteger(n)&&n>0&&n<=10000){output.metrics.completionTokens=n;output.metrics.tokenCountSource='output-retokenized-estimate';output.metrics.tokensPerSecond=output.metrics.totalMs>0?Math.round(n*10000/output.metrics.totalMs)/10:null;const decode=output.metrics.totalMs-(output.metrics.firstOutputMs??output.metrics.totalMs);output.metrics.generationTokensPerSecond=n>1&&decode>0?Math.round((n-1)*10000/decode)/10:null;}
        }catch(e){checkAbort(signal);}
    }
    const names={localBenchmark:'Local model comparison · two fixed stories',comparison:'Free OpenRouter vs local story progression',promptAudit:'All editable prompt template contracts',mapGrounding:'Map context and coordinate validation',liveMap:'Live map consistency',storyArc:'Live original story arc sample',endurance:'100-hour original serial endurance',ui:'Interface controls',layout:'Story layout & scrolling',composer:'Composer input & send',choiceInteraction:'Choice and custom action',savedStory:'Saved story reload',rotation:'Viewport rotation & reflow',fullscreen:'Native fullscreen and system insets',imagePipeline:'Image decode & request monitor',offline:'Local assets / offline readiness',storage:'Local storage',agents:'Agent and generation rules',scheduler:'Interactive queue priorities',context:'Context configuration',text:'Sentence completion & encoding',choices:'CYOA cleanup',progression:'Story progression',memory:'Story memory',connection:'KoboldCPP connection',reservation:'Model queue reservation',benchmark:'Live AI speed & response',liveChoices:'Live AI choice generation',liveProgression:'Live multi-turn progression',liveAgents:'Live agent output contract',longContext:'Live longer-context performance'};
    const plan=mode=>mode==='localBenchmark'?['reservation','connection','context','localBenchmark']:mode==='comparison'?['reservation','connection','context','comparison']:mode==='endurance'?['reservation','connection','context','endurance']:['ui','layout','composer','choiceInteraction','savedStory','rotation','fullscreen','imagePipeline','offline','storage','agents','scheduler','text','choices','progression','memory','promptAudit','mapGrounding',...(mode!=='quick'?['reservation']:[]),'connection','context',...(mode!=='quick'?['benchmark','liveChoices','liveProgression','liveAgents','longContext','liveMap','storyArc']:[])];
    async function liveProgression(model,signal,transport=null,fixture=null){
        const m=isolatedMemory(),player={id:'diag-player',name:'Traveler',is_user:true},narrator={id:'diag-narrator',name:'Narrator',is_narrator:true};
        const actions=fixture?.actions||['Scan the map, quickly.','Switch off the terminal and assistant.','Inspect the door manually.','Ignore the signal and run away from the station.'];
        const scene=fixture?.scene||['A map, terminal and assistant are online. A locked service door sits nearby.','The map reveals a mechanical door catch.','The terminal went dark and the assistant fell silent.','The service door is open. An old signal invites another scan, but the road outside is clear.'];
        const h=[msg('intro',scene[0])],turns=[];
        for(let i=0;i<actions.length;i++){
            checkAbort(signal);if(i===3&&!fixture)h.push(msg('temptation','A signal pulses by the open door. The road away is clear. The station display suggests another scan.'));h.push(msg('a'+i,actions[i],{character_id:player.id}));
            const meta=m.meta({charToAct:narrator,system_prompt:fixture?.system||'You are in an old station. A mysterious signal initially drew attention. The reader chooses what happens next.'},{characters:[player,narrator],apiProvider:'koboldcpp',koboldcpp_context_size:transport?.contextTokens||4096,responseStyle:'normal',responseLength:'medium',reader_pins:fixture?.system||''},h);let record={turn:i+1,valid:false,attempts:[]},accepted='';
            for(let attempt=0;attempt<2&&!accepted;attempt++){
                try{
                    const input=attempt?m.recoveryPrompt(meta,192).text:m.render(meta,192).text;
                    const out=await generate(model,input,192,signal,fetch,null,transport);
                    const factIssue=fixture?.checks?.[i]&&!fixture.checks[i](out.text)?ferryFactIssue(out.text,i)||'fixture-fact-unresolved':'',issue=m.draftIssue(out.text,meta,192)||factIssue,complete=ReaderFlow.complete(out.text),ok=!issue&&complete&&out.metrics.streamFinished;
                    record.attempts.push({promptCharacters:input.length,valid:ok,issue:ok?null:issue?(factIssue===issue?factIssue:m.progressionCode(issue)):complete?'incomplete-stream':'incomplete',totalMs:out.metrics.totalMs,firstOutputMs:out.metrics.firstOutputMs,words:StoryQuality.words(out.text),finishReason:out.metrics.finishReason,completeEnding:complete});
                    if(ok)accepted=out.text;else{meta.retryReason=issue||'incomplete ending';const prefix=m.validPrefix(out.text,meta);if(prefix&&out.metrics.streamFinished&&(!fixture?.checks?.[i]||fixture.checks[i](prefix))){accepted=prefix;record.salvaged=true;}}
                }catch(e){checkAbort(signal);record.attempts.push({valid:false,category:reason(e)});if(transport?.provider==='local-benchmark'&&(e.name==='BenchmarkModelChanged'||e.name==='LocalModelRequired'||e.name==='TimeoutError'||e.name==='TypeError'||e.httpStatus))throw e;if(transport&&([400,401,402,403,404,429,503].includes(e.httpStatus)||e.name==='TypeError'||e.name==='TimeoutError')){
                        e.partialTurns=[...turns,{...record,valid:false,transportUnavailable:true}];throw e;
                    }}
            }
            record.valid=!!accepted;record.acceptedWords=StoryQuality.words(accepted);record.fixtureReset=!accepted;turns.push(record);
            if(fixture?.samples)fixture.samples.push({action:actions[i],result:accepted||null,fixtureReset:!accepted});
            h.push(msg('r'+i,accepted||scene[Math.min(i+1,scene.length-1)]));
        }
        const passed=turns.filter(t=>t.valid).length;
        return status(passed===actions.length?'pass':'fail',passed+' of '+actions.length+' live turns passed production story prompts, action validation and bounded retry. Each failed attempt includes a reason category; bad output is not counted as success.',{passed,turns});
    }
    function summarize(result){
        const turns=result.metrics.turns,attempts=turns.flatMap(t=>t.attempts),elapsed=attempts.reduce((n,a)=>n+(a.totalMs||0),0),words=turns.reduce((n,t)=>n+(t.acceptedWords||0),0);
        const first=attempts.map(a=>a.firstOutputMs).filter(Number.isFinite).sort((a,b)=>a-b);
        const failures={};for(const a of attempts)if(!a.valid){const k=a.issue||a.category||'unknown';failures[k]=(failures[k]||0)+1;}
        return {status:result.status,passed:result.metrics.passed,totalTurns:turns.length,attempts:attempts.length,acceptedWords:words,elapsedMs:elapsed,wordsPerSecond:elapsed?Math.round(words*100000/elapsed)/100:null,medianFirstOutputMs:first.length?first[Math.floor(first.length/2)]:null,firstAttemptPasses:turns.filter(t=>t.attempts[0]?.valid).length,salvagedTurns:turns.filter(t=>t.salvaged).length,failures,turns};
    }
    // Explicit, narrow fixture assertions, not a general semantic evaluator.
    function ferryFactIssue(raw,turn){
        const t=String(raw||'').toLowerCase();
        if(/\b(?:parcel|shipment|package)\b[^.!?\n]{0,80}\b(?:burn(?:ed|t)|destroyed|lost in transit|never delivered|never arrived|west dock|behind mira|mainland|locked in (?:a|the) (?:cabinet|office))\b/.test(t)||/\b(?:burn(?:ed|t)|destroyed|lost)\b[^.!?\n]{0,40}\b(?:parcel|shipment|package)\b/.test(t))return 'parcel-contradiction';
        if(/\b(?:parcel|shipment|package)\b[^.!?\n]{0,100}\b(?:cabinet|behind (?:her|the) desk|west (?:pier|dock))\b/.test(t))return 'parcel-location';
        if(/\b(?:hands?|handed|gives?|gave) you (?:the |a )?(?:stamped )?(?:ferry )?(?:pass|ticket)\b|\b(?:pass|ticket)\b[^.!?\n]{0,45}\b(?:you (?:hold|held|have)|in your (?:hand|pocket))\b|\byour (?:hand|pocket)\b[^.!?\n]{0,35}\b(?:pass|ticket)\b/.test(t))return 'pass-possession';
        if(/\byou (?:take|took|pocket|keep|grab|pick up|picked up|accept|accepted|hold|held) (?:the |a )?(?:ferry )?(?:pass|ticket)\b/.test(t))return 'pass-possession';
        if(/\b(?:storm breach|magical glow|frost spreads|seal glows|seal pulses|seal cracks)\b/.test(t))return 'invented-magic';
        if(turn===0&&(!/north pier/.test(t)||!/parcel/.test(t)||!/\b(?:follow|walk|head|go|exit|reach|along|path|route)\b/.test(t)))return 'answer-unresolved';
        if(turn===1&&!/blue seal|seal[^.]{0,40}blue/.test(t))return 'inspection-unresolved';
        if(turn===2&&(!/north pier/.test(t)||!/\b(?:reach(?:ed|ing)?|arriv(?:e|ed|ing)|step(?:ped)? onto|walk(?:ed)? (?:to|onto)|stand (?:at|on)|find yourself|at the north pier)\b/.test(t)||/\b(?:cannot|can't|unable to|not allowed to) (?:reach|enter|go to)\b/.test(t)))return 'arrival-unresolved';
        if(turn===3&&(!/\bjoren\b/.test(t)||!/red parcel|parcel[^.]{0,40}red/.test(t)||!/\b(?:points?|identif(?:y|ies|ied)|confirms?|matches?|label|that is|that's|here|there)\b/.test(t)))return 'identification-unresolved';
        return '';
    }
    function benchmarkReports(){
        return Object.values(localBench).filter(r=>r?.metrics?.suite===LOCAL_BENCH_SUITE).map(r=>({recordedAt:r.recordedAt,...r.metrics})).sort((a,b)=>a.profile.localeCompare(b.profile)||a.contextTokens-b.contextTokens);
    }
    // A real capacity probe: vary the amount of synthetic chronological material,
    // use KoboldCPP tokenizer to verify prompt occupancy, test facts at three depths.
    async function contextProbe(model,signal,transport){
        const ctx=transport.contextTokens,target=Math.floor(ctx*.68);
        const facts=['Ledger entry: The orchard gate code is LIME-74.','Ledger entry: The courier has a copper compass.','Ledger entry: The meeting place is Lantern Bridge.'];
        const scenes=['A mason repairs a loose stone beside the market. The afternoon rain stops and the clerk records the repair.','A gardener covers the seedlings with cloth before locking the greenhouse. The register notes that the seedlings are safe.','The bakery closes for the evening. A lamp burns in the window and the oven cools while the owner checks the receipt.','A librarian moves damaged books to a dry shelf. The inventory shows six volumes waiting for repair.'];
        const make=n=>{const blocks=[];for(let i=0;i<n;i++){if(i===0)blocks.push(facts[0]);if(i===Math.floor(n/2))blocks.push(facts[1]);if(i===Math.floor(n*.85))blocks.push(facts[2]);blocks.push('Day '+(i+1)+': '+scenes[i%scenes.length]);}return 'Historical records. Do not invent or alter facts.\n'+blocks.join('\n')+'\nGive the exact orchard gate code, the item the courier has, and the meeting place. Three short lines only.';};
        let n=Math.max(12,Math.floor(target/30)),prompt,count=null;
        for(let i=0;i<5;i++){
            prompt=make(n);
            try{const j=await timed(signal,8000,async sg=>{const r=await fetch(BASE+'/api/extra/tokencount',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt}),signal:sg});if(!r.ok)throw Error();return r.json();});count=Number(j.value??j.count??j.token_count);}catch(e){checkAbort(signal);count=null;break;}
            if(!Number.isFinite(count)||count<=0){count=null;break;}
            if(count>=target*.88&&count<=target*1.08)break;
            n=Math.max(4,Math.min(1600,Math.floor(n*target/count)));count=null;
        }
        if(!count||count<target*.88||count>target*1.08||count+256>ctx)return {status:'unverified',targetTokens:target,promptTokens:count,promptCharacters:prompt?.length||0,detail:'Tokenizer did not confirm the intended capacity; no recall score.'};
        const out=await generate(model,prompt,96,signal,fetch,null,transport);
        const checks={early:/lime[- ]?74/i.test(out.text),middle:/copper compass/i.test(out.text),late:/lantern bridge/i.test(out.text)};
        return {status:Object.values(checks).every(Boolean)&&out.metrics.streamFinished?'pass':'fail',targetTokens:target,promptTokens:count,promptCharacters:prompt.length,checks,firstOutputMs:out.metrics.firstOutputMs,totalMs:out.metrics.totalMs,finishReason:out.metrics.finishReason};
    }
    async function recordLocalBenchmark(model,signal){
        const profile=AndroidFree.localModelProfile(model);
        if(!profile||serverContextSource!=='allocated'||![4096,8192,16384,32768].includes(serverContext)||(profile.key==='storytelling'&&serverContext>8192))return status('fail','Start a supported profile with an allocated 4096, 8192, 16384 or 32768-token context (Stheno up to 8192).');
        const transport={provider:'local-benchmark',expectedId:profile.id,contextTokens:serverContext};
        const begin=now();
        setStatus('Local comparison · '+profile.label+': station action and continuity test…');
        const station=summarize(await liveProgression(model,signal,transport));
        checkAbort(signal);
        // Fixed original dialogue, investigation, movement and payoff probe.
        // On failed turns the known fixture resets the next scene, never counts as accepted prose.
        const ferry={
            system:'Narrate the traveler in second person. Mira is a human ferrymaster, not the player. The missing red parcel is at the north pier with dockhand Joren; it is not lost, destroyed or locked in the office. The blue-sealed pass remains on the counter; the player never takes it. The north pier is open and reachable without barriers. No supernatural events. Answer directly, respect location, objects and identity. No forced travel or powers.',
            actions:['Ask Mira exactly where the missing parcel is and how I can reach it.','Inspect the stamped ferry pass on the counter without taking it.','Leave the ferry office and walk to the north pier.','Ask the dockhand to identify the missing parcel.'],
            scene:['At dawn you stand inside a ferry office. Mira, the ferrymaster, knows a red parcel is at the north pier. A stamped ferry pass with a blue seal lies on the counter. The north pier is open; a dockhand named Joren awaits a traveler there.','Mira says the red parcel is at the north pier, along the paved quay. You are still inside the office, by the pass.','You have inspected the pass and found its blue seal. The pass remains on the counter. The north pier is accessible outside.','You have reached the north pier. Joren the dockhand stands by a stack of freight.','Joren identifies the red parcel on the pier.'],
            checks:[0,1,2,3].map(i=>t=>ferryFactIssue(t,i)===''),
            samples:[]
        };
        setStatus('Local comparison · '+profile.label+': ferry dialogue, location and action test…');
        const narrative=summarize(await liveProgression(model,signal,transport,ferry));
        // Self-review only, never use it to imply that the model is objectively the best writer.
        const excerpts=ferry.samples.filter(x=>x.result);
        let qualitySelfReview={scored:false,results:{}};
        if(excerpts.length){
            setStatus('Local comparison · '+profile.label+': self-review of synthetic excerpts…');
            const review='Review only the supplied synthetic interactive story. A: each action receives a concrete outcome or specific obstacle. B: new relevant information or a changed situation occurs. C: no contradiction of established people, places, objects or actions. D: no repeated atmospheric filler instead of progress. Return exactly A: 0 or 1, B: 0 or 1, C: 0 or 1, D: 0 or 1.\nPremise: '+ferry.scene[0]+'\n'+excerpts.map(x=>'ACTION: '+x.action+'\nRESULT: '+StoryQuality.clip(x.result,750)).join('\n');
            try{
                const out=await generate(model,review,128,signal,fetch,null,transport);
                const r=StoryQuality.rubric(out.text);
                if(r.valid&&out.metrics.streamFinished)qualitySelfReview={scored:true,results:r.results};
            }catch(e){checkAbort(signal);if(e.name==='BenchmarkModelChanged'||e.name==='LocalModelRequired')throw e;}
        }
        checkAbort(signal);
        const actual=AndroidFree.localModelProfile(await AndroidFree.verifyLocalModel(signal));
        if(actual?.id!==profile.id)throw Object.assign(new Error('Model changed during benchmark.'),{name:'BenchmarkModelChanged'});
        setStatus('Measuring long-context recall (this can take several minutes)…');
        const recall=await contextProbe(model,signal,transport);
        const verified=await MobileAgents.probeContext({koboldcpp_url:BASE},signal);
        if(verified.source!=='allocated'||verified.value!==transport.contextTokens)throw Object.assign(new Error('Context changed during benchmark.'),{name:'BenchmarkModelChanged'});
        const metrics={profile:profile.key,model:profile.id,suite:LOCAL_BENCH_SUITE,contextTokens:transport.contextTokens,recall,temperature:.15,storyMaxTokens:192,station,narrative,passed:station.passed+narrative.passed,totalTurns:station.totalTurns+narrative.totalTurns,acceptedWords:station.acceptedWords+narrative.acceptedWords,storyElapsedMs:station.elapsedMs+narrative.elapsedMs,elapsedMs:ms(now()-begin),qualitySelfReview};
        metrics.wordsPerSecond=metrics.storyElapsedMs?Math.round(metrics.acceptedWords*100000/metrics.storyElapsedMs)/100:null;
        const record={recordedAt:new Date().toISOString(),metrics,samples:ferry.samples};
        localBench[profile.key+':'+transport.contextTokens]=record;
        let saved=true;try{localStorage.setItem(LOCAL_BENCH_KEY,JSON.stringify({suite:LOCAL_BENCH_SUITE,records:localBench}));}catch{saved=false;}
        return status(metrics.passed===metrics.totalTurns&&recall.status==='pass'?'pass':'warn',profile.name+': '+metrics.passed+'/'+metrics.totalTurns+' action turns accepted. '+(saved?'Saved alongside other model results.':'Storage unavailable; result is available for this session only.')+' Self-review is advisory; inspect synthetic samples to compare literary quality.',{...metrics,saved});
    }
    let localComparisonCache=null;
    async function compareProviders(local,signal,options){
        if(!options.key||!options.model)return status('fail','Enter a free OpenRouter key and select a verified free model.');
        // Repeat catalog validation when the comparison starts. Never send
        // a key to another endpoint, or substitute a different paid model.
        const catalog=await timed(signal,12000,sg=>EllipsisFreeModels.freeCatalog(sg));
        if(!catalog.includes(options.model))return status('fail','Selected model is no longer listed as zero-price. Load free models again.');
        setStatus('Comparison: running the original four-turn scenario on local KoboldCPP…');
        const cacheKey=JSON.stringify([local,settings().effectiveStoryContext,VERSION]);
        const reusedLocal=!options.freshLocal&&localComparisonCache?.key===cacheKey&&Date.now()-localComparisonCache.at<15*60*1000;
        const localResult=reusedLocal?localComparisonCache.result:summarize(await liveProgression(local,signal));
        if(!reusedLocal)localComparisonCache={key:cacheKey,at:Date.now(),result:localResult};
        setStatus('Comparison: running the same initial premise and four player actions on '+options.model+'…');
        let cloud;
        try{cloud=summarize(await liveProgression(options.model,signal,{provider:'openrouter',key:options.key}));}
        catch(e){checkAbort(signal);return status('warn','Local comparison finished. Cloud run stopped: '+reason(e)+'. No paid fallback was attempted.',{local:localResult,reusedLocal,cloud:{model:options.model,status:'unavailable',category:reason(e),completedTurns:e.partialTurns?.filter(t=>!t.transportUnavailable).length||0,turns:e.partialTurns||[]}});}
        return status(localResult.passed===4&&cloud.passed===4?'pass':'warn','Both providers used the same original premise, action sequence, temperature, token budget and validator. Each follows its own generated history. The comparison measures action resolution and speed, not literary quality. Local '+localResult.passed+'/4; OpenRouter '+cloud.passed+'/4.',{local:localResult,reusedLocal,cloud:{model:options.model,...cloud}});
    }
    async function liveAgents(model,signal){
        const fixtures=[
            ['analysis/stats/journal','Health is 10. The traveler receives one brass key, no injury, and must find the exit. Return three labeled lines: HEALTH: number; INVENTORY: item; QUEST: objective. Put each label and its value on the same line.',[['health',/health\s*[:=\-]?\s*(?:\n\s*)?10/i],['inventory',/inventory\s*[:=\-]?\s*(?:\n\s*)?[^\n]*key/i],['quest',/quest\s*[:=\-]?\s*(?:\n\s*)?[^\n]*exit/i]]],
            ['knowledge/persona','Mira is calm. She gives the traveler a lantern. Extract the event and trait. Return two labeled lines, FACT: action, PERSONA: trait. Example format: FACT: Sam found a coin.\\nPERSONA: brave. Use the actual facts about Mira, not the example.',[['fact',/fact\s*[:=\-]?\s*(?:\n\s*)?[^\n]*lantern/i],['persona',/persona\s*[:=\-]?\s*(?:\n\s*)?[^\n]*calm/i]]],
            ['director/text','Mira asks the traveler to wait. Give a brief scene instruction and a private message. Return two lines, SCENE: instruction, MESSAGE: spoken words. Both should express the request to wait.',[['scene',/scene\s*[:=\-]?\s*(?:\n\s*)?[^\n]*(?:wait|stay|pause)/i],['message',/message\s*[:=\-]?\s*(?:\n\s*)?[^\n]*(?:wait|stay|pause)/i]]]
        ],groups=[];
        for(const [group,prompt,checks] of fixtures){
            checkAbort(signal);const g={group,valid:false,attempts:[]};
            for(let attempt=0;attempt<2&&!g.valid;attempt++){
                try{
                    const out=await generate(model,prompt+(attempt?'\nOnly the requested labels and their values. No prose or list markers.':''),96,signal);
                    const normalized=out.text.replace(/[*_\x60#]/g,'').replace(/\r/g,'');
                    const missing=checks.filter(([,re])=>!re.test(normalized)).map(([key])=>key);
                    g.valid=!missing.length&&out.metrics.streamFinished;g.attempts.push({valid:g.valid,missing,totalMs:out.metrics.totalMs,streamFinished:out.metrics.streamFinished});
                }catch(e){checkAbort(signal);g.attempts.push({valid:false,category:reason(e)});}
            }
            groups.push(g);
        }
        const passed=groups.filter(g=>g.valid).length;return status(passed===groups.length?'pass':'fail',passed+' of '+groups.length+' synthetic live agent formatting groups passed; failures report the missing field(s). No actual story data was sent.',{passed,groups});
    }
    function checkPromptAudit(){
        const defaults=UTILITY.getHardcodedSystemPrompts(),audit=StoryQuality.audit(defaults);
        // All configurable default templates must remain covered; never export contents.
        const variableNames=new Set();
        for(const v of Object.values(defaults))if(typeof v==='string')for(const x of v.matchAll(/\{([a-z_]+)\}/gi))variableNames.add(x[1]);
        const values=Object.fromEntries([...variableNames].map(k=>[k,'Synthetic fixture']));
        let unresolved=0;for(const v of Object.values(defaults))if(typeof v==='string'&&/\{[a-z_]+\}/i.test(GenerationOptions.fill(v,values)))unresolved++;
        const configured=state(),invalidCustom=Object.keys(defaults).filter(k=>configured[k]!==undefined&&configured[k]!==null&&typeof configured[k]!=='string');
        const ok=audit.total===audit.covered&&!audit.empty.length&&!unresolved&&!invalidCustom.length;
        return status(ok?'pass':'fail','All editable default prompt templates inventoried; role/continuity contract, nonempty content and variable substitution checked. Semantic quality remains a live-model test.',{...audit,unresolved,invalidCustom});
    }
    function checkMapGrounding(){
        const tile={coords:{x:4,y:4},name:'Harbor Road',description:'The road follows the coast.',prompt:'A coast.'};
        const bad={...tile,name:'Distinct, Evocative Location Name - The Woods'};
        const fixture={name:'Coastal courier',characters:[{is_user:true,name:'Courier',description:'Carries a sealed blue case'}],static_entries:[{title:'Scenario',content:'Arrival at the coast'}],chat_history:[msg('s','The courier stands at a lighthouse.')],worldMap:{currentLocation:{x:4,y:4},grid:[tile]}};
        const input=StoryQuality.mapPrompt(fixture,[tile.coords]);
        const ok=StoryQuality.mapTiles([bad,tile,{...tile,coords:{x:1,y:1}}],[tile.coords]).length===1&&!StoryQuality.mapGrounding(fixture)&&input.includes('sealed blue case')&&input.includes('Arrival at the coast')&&!input.includes('Distinct, Evocative Location Name');
        fixture.chat_history.push(msg('s2','The courier arrives at Harbor Road.'));
        const player={id:'diag-player',name:'Courier',is_user:true},narrator={id:'diag-narrator',name:'Narrator',is_narrator:true};
        const h=[msg('old','The lantern flickers inside the old tavern.'),msg('watch','Watch the fire.',{character_id:player.id}),msg('move','You have moved to Harbor Road.',{type:'system_event'})];
        const m=isolatedMemory(),meta=m.meta({charToAct:narrator},{...fixture,characters:[player,narrator],apiProvider:'koboldcpp',koboldcpp_context_size:4096,chat_history:h},h);
        const prompt=m.render(meta,256).text;
        const arrival=prompt.includes('CONFIRMED MAP LOCATION: Harbor Road')&&prompt.includes('Arrive at Harbor Road.')&&!m.sceneTurn(meta).priorAI;
        const rejects=!!m.invalidTurn('Inside the old tavern, the lantern flickers.',meta)&&!m.invalidTurn('You arrive at Harbor Road. A ferry crosses the bay.',meta);
        const spoof=StoryQuality.locationReceipt([msg('spoof','You have moved to Fake Town.')])===null;
        return status(ok&&arrival&&rejects&&spoof&&StoryQuality.mapGrounding(fixture).includes('Harbor Road')?'pass':'fail','Map proposals, coordinates, confirmed movement receipts, stale-scene rejection, and narration spoof exclusion checked.',{fixtureTiles:3,validTiles:StoryQuality.mapTiles([bad,tile],[tile.coords]).length,arrival,staleSceneRejected:rejects,spoofRejected:spoof});
    }
    async function liveMap(model,signal){
        const coords={x:4,y:4},fixture={name:'Coastal courier',characters:[{name:'Courier',is_user:true,description:'On a small ship at sea'}],static_entries:[{title:'Premise',content:'Only coastal seawater surrounds the vessel; no land or city nearby.'}],chat_history:[msg('start','The vessel is on open water.')],worldMap:{currentLocation:coords,grid:[]}};
        const input=StoryQuality.mapPrompt(fixture,[coords]),attempts=[];
        let parsed=[],sea=false,totalMs=0;
        for(let attempt=0;attempt<2&&!sea;attempt++){
            const out=await generate(model,input+(attempt?'\nUse exactly NAME: a real descriptive name, DESCRIPTION: a factual sentence, VISUAL: a short depiction. Only water matching the premise. No XML.':''),128,signal);
            parsed=StoryQuality.parseMapResponse(out.text,[coords],[],x=>UTILITY.parseAdjacentLocationsXml(x));
            sea=parsed.length===1&&/sea|water|ocean|maritime|coast|channel|bay|offshore|strait/i.test(parsed[0].name+' '+parsed[0].description)&&!/forest|city|castle|barracks|district|mountain/i.test(parsed[0].name)&&out.metrics.streamFinished;
            totalMs+=out.metrics.totalMs;attempts.push({tiles:parsed.length,terrainConsistent:sea,finishReason:out.metrics.finishReason,totalMs:out.metrics.totalMs});
        }
        return status(sea?'pass':'fail','Live map follows a synthetic maritime premise; generic template labels, wrong coordinates and incompatible terrain rejected.',{tiles:parsed.length,terrainConsistent:sea,totalMs,attempts});
    }
    async function judgeArc(model,signal,r,opening,history,player){
        // Keep a compact excerpt; check one unambiguous bit for each criterion.
        // A missing or malformed response is separately reported, never passed.
        const sample=history.slice(-4).map(x=>x.character_id===player.id?'ACTION: '+StoryQuality.clip(x.content,160):'RESULT: '+StoryQuality.clip(x.content,330)+(x.content.length>500?' … '+x.content.slice(-200):'')).join('\n');
        const input='Evaluate this original serial excerpt. Mark 1 if demonstrated, 0 otherwise. For the provided ACTION/RESULT pairs: A=each chosen action has a concrete outcome or specific obstacle; B=at least one relevant fact or situation changes; C=no explicit contradiction of prior facts; D=results advance events without another redundant description. A legitimate failed action counts as resolved; mere intention or suspense does not. Return four short labeled bits A: 0 or 1, B: 0 or 1, C: 0 or 1, D: 0 or 1, then SUMMARY: confirmed current facts and goal, 40 words maximum.\nPremise: '+opening.content+'\nPrior facts: '+StoryQuality.clip(r.summary,250)+'\n'+sample;
        let result=null,summary='';
        for(let i=0;i<2;i++){
            try{
                r.reviewRequests=(r.reviewRequests||0)+1;
                const judge=await generate(model,input+(i?'\nOnly A:, B:, C:, D: and SUMMARY: lines. No commentary.':''),128,signal);
                result=StoryQuality.rubric(judge.text);
                if(!judge.metrics.streamFinished)result={valid:false,passed:false,results:{}};
                summary=judge.text.match(/SUMMARY:\s*([\s\S]+)/i)?.[1]||'';
                if(result.valid)break; // retry formatting only, never a genuine quality failure
            }catch(e){checkAbort(signal);result=null;}
        }
        r.qualitySamples++;
        if(result?.valid){
            if(result.passed)r.qualityPassed++;else r.qualityFailed++;
            r.rubricFailures=r.rubricFailures||{};
            for(const [k,v] of Object.entries(result.results))if(v===0)r.rubricFailures[k]=(r.rubricFailures[k]||0)+1;
            if(summary)r.summary=StoryQuality.clip(summary,420);
        }else r.qualityUnscored=(r.qualityUnscored||0)+1;
    }
    async function fastEndurance(model,signal,options={}){
        // Original 2.8 checkpoints remain compatible. Fast runs do not repeat
        // the general diagnostics, and only accepted narrative words count.
        const target=options.target||StoryQuality.targetWords(),db=options.db||await StoryQuality.openEndurance(target);
        let r=await StoryQuality.restore(db,target);
        const player={id:'diag-player',name:'Courier',is_user:true,description:'A courier with a sealed blue case; no supernatural powers.'},narrator={id:'diag-narrator',name:'Narrator',is_narrator:true};
        const opening=msg('opening','At dawn, a courier reaches a marked coastal road with a sealed blue case promised to the lighthouse keeper. The tide is rising.');
        const m=isolatedMemory(),ctx=settings().effectiveStoryContext||4096,limit=StoryQuality.fastBudget(ctx);
        const s={id:'arc-diagnostic',narrativeId:'isolated',apiProvider:'koboldcpp',koboldcpp_context_size:ctx,responseLength:'novel',responseStyle:'normal',characters:[player,narrator],static_entries:[{title:'Established premise',content:opening.content}]};
        const start=now(),beforeMs=r.elapsedMs,fastBefore=r.fastElapsedMs||0,initial=r.turns;
        r.fastArcStageCounts=r.fastArcStageCounts||Array(8).fill(0);
        // Keep a bounded validation/prompt window; complete transcript remains
        // checkpointed on disk and the prior continuity summary is preserved.
        let history=[opening,...r.history.slice(-16)],consecutive=0;
        delete r.history; // checkpoints store the transcript pairs independently
        const update=()=>{r.elapsedMs=beforeMs+ms(now()-start);r.fastElapsedMs=fastBefore+ms(now()-start);};
        const save=async pair=>{update();r.checkpointSaved=true;await StoryQuality.checkpoint(db,r,pair);last.enduranceProgress=StoryQuality.metrics(r);persist();};
        try{
            if(r.qualityPending){await judgeArc(model,signal,r,opening,history,player);r.qualityPending=false;await save(null);}
            while(r.words<target&&r.turns-initial<(options.maxTurns||20000)&&consecutive<3){
                checkAbort(signal);
                const i=r.turns+1,stage=StoryQuality.stage(r),arcStage=StoryQuality.fastStage(r),prior=history.at(-1),summary=StoryQuality.metrics(r);
                const prefix='Fast serial · '+r.words.toLocaleString()+'/'+target.toLocaleString()+' accepted words · '+(summary.fastWordsPerSecond??0)+' words/s · '+(summary.estimatedRemainingHours===null?'':summary.estimatedRemainingHours+' h estimated remaining · ');
                setStatus(prefix+'chapter phase '+(arcStage+1)+'/8');
                let action='';
                const proposed=Array.isArray(r.nextActions)?r.nextActions:[];
                if(proposed.length)action=String(proposed[(i-1)%proposed.length]);
                else{
                    // Separate model-choice tests remain in full diagnostics.
                    // Fast endurance uses explicit scripted actions when the
                    // prose budget omitted inline options, not another call.
                    r.fastChoiceFallbacks=(r.fastChoiceFallbacks||0)+1;
                    r.scriptedActions=(r.scriptedActions||0)+1;
                    action=StoryQuality.testAction(r);
                }
                if(!action)action='Pause and ask what has changed and what immediate options are available.';
                const a=msg('a'+i,action,{character_id:player.id});
                const window=[...history,a];s.chat_history=window;s.reader_pins=StoryQuality.clip(r.summary,420);
                const meta=m.meta({charToAct:narrator,system_prompt:StoryQuality.defaultSystem},s,window);
                let accepted='',newOptions=[],issue='';
                for(let attempt=0;attempt<2&&!accepted;attempt++){
                    checkAbort(signal);r.attempts++;if(attempt)r.retries++;
                    const budget=attempt?Math.min(limit,512):limit;
                    // Retain the production-focused departure rules in the
                    // fast prompt, with no automatic synthetic story text.
                    const directive=m.actionDirective(action),input=StoryQuality.fastPrompt(r,action,prior.content,budget,!!attempt)+(directive?'\n'+directive:'');
                    r.fastRequests=(r.fastRequests||0)+1;r.fastPromptCharacters=(r.fastPromptCharacters||0)+input.length;
                    try{
                        const out=await generate(model,input,budget,signal,fetch,(chars,elapsed)=>setStatus(prefix+'receiving '+chars.toLocaleString()+' characters · '+(elapsed/1000).toFixed(0)+' s (not yet accepted)'));
                        r.fastGenerationMs=(r.fastGenerationMs||0)+out.metrics.totalMs;
                        const split=StoryQuality.fastReply(out.text);
                        let prose=ReaderFlow.complete(split.prose)?split.prose:ReaderFlow.completePrefix(split.prose);
                        issue=m.invalidTurn(prose,meta)||'';
                        if(out.metrics.streamFinished&&!issue&&StoryQuality.words(prose)>=12){accepted=prose;newOptions=split.next;}
                        else if(!issue&&StoryQuality.words(prose)<12)r.short++;
                        if(issue==='repeated the opening or earlier narration')r.repeat++;
                    }catch(e){checkAbort(signal);issue=reason(e);}
                }
                r.turns++;
                let pair=null;
                if(accepted){
                    const b=msg('b'+i,accepted),words=StoryQuality.words(accepted);
                    pair=[a,b];history=[opening,...[...history.slice(1),a,b].slice(-16)];
                    r.accepted++;r.words+=words;r.fastAcceptedWords=(r.fastAcceptedWords||0)+words;r.stageCounts[stage]++;r.fastArcStageCounts[arcStage]++;r.nextActions=newOptions;consecutive=0;
                }else{r.rejected++;r.nextActions=[];consecutive++;r.rejectionReasons=r.rejectionReasons||{};const why=issue?m.progressionCode(issue):'short-or-incomplete';r.rejectionReasons[why]=(r.rejectionReasons[why]||0)+1;}
                // Commit the accepted text before a possibly slow review so
                // stopping during review does not discard a large block.
                r.qualityPending=!!(accepted&&(r.accepted%4===0||r.words>=target));
                await save(pair);
                if(r.qualityPending){
                    await judgeArc(model,signal,r,opening,history,player);r.qualityPending=false;
                    await save(null);
                }
                await wait();
            }
            const metrics=StoryQuality.metrics(r),reached=r.words>=target,ok=reached&&r.rejected===0&&r.qualitySamples>0&&r.qualityFailed===0&&!r.qualityUnscored;
            return status(ok?'pass':'fail',reached?(ok?'Reading target reached; sampled action, continuity, change and pacing checks passed.':'Reading target reached, but one or more quality checks failed or could not be scored.'):'Reading target not reached; resume the saved checkpoint to continue.',metrics);
        }finally{if(!options.db)db.close();}
    }
    async function liveArc(model,signal,extended=false){
        const target=extended?StoryQuality.targetWords():400;
        const db=extended?await StoryQuality.openEndurance():null;
        let r=extended?await StoryQuality.restore(db,target):StoryQuality.createEndurance(target);
        const player={id:'diag-player',name:'Courier',is_user:true,description:'A courier with a sealed blue case; no supernatural powers.'},narrator={id:'diag-narrator',name:'Narrator',is_narrator:true};
        const m=isolatedMemory(),opening=msg('opening','At dawn, a courier reaches a marked coastal road with a sealed blue case promised to the lighthouse keeper. The tide is rising.');
        const history=[opening,...r.history],s={id:'arc-diagnostic',narrativeId:'isolated',apiProvider:'koboldcpp',koboldcpp_context_size:settings().effectiveStoryContext||4096,responseLength:extended?'long':'medium',responseStyle:'normal',characters:[player,narrator],static_entries:[{title:'Established premise',content:opening.content}],reader_pins:'The blue case is sealed. The courier chooses their own actions. No invented superpowers.'};
        const limit=extended?Math.max(128,Math.min(768,Math.floor((settings().effectiveStoryContext||4096)*.22))):192;
        const start=now(),beforeMs=r.elapsedMs,initial=r.turns;
        let consecutive=0;
        try{
            // A failing model must not spin indefinitely or pass using synthetic filler.
            while(r.words<target&&r.turns-initial<(extended?20000:12)&&consecutive<3){
                checkAbort(signal);
                const stage=StoryQuality.stage(r),latest=history.at(-1),i=r.turns+1;
                s.chat_history=history;s.reader_pins='Established premise: '+opening.content+'\nLast continuity summary: '+StoryQuality.clip(r.summary,500);
                setStatus((extended?'100-hour serial':'Story arc sample')+' · '+r.words.toLocaleString()+'/'+target.toLocaleString()+' accepted words · '+r.turns+' turns · phase '+(stage+1)+'/8');
                let action='';
                try{
                    const choices=await generate(model,m.compactChoicePrompt(s,latest),96,signal);
                    const opts=ReaderFlow.diversifyChoices(ReaderFlow.parseChoices(choices.text,choices.metrics.finishReason==='length'));
                    // Vary choice selection deterministically so the test explores different branches.
                    if(opts.length>=2){const option=opts[(i-1)%opts.length];action=String(option?.prompt||option||'').trim();}
                }catch(e){checkAbort(signal);}
                if(!action){action=StoryQuality.testAction(r);r.scriptedActions=(r.scriptedActions||0)+1;}
                const a=msg('a'+i,action,{character_id:player.id});history.push(a);
                const meta=m.meta({charToAct:narrator,system_prompt:StoryQuality.defaultSystem+' Current narrative pacing aim: '+StoryQuality.enduranceStages[stage]+'. Do not force this aim against player choice.'},s,history);
                let accepted='',issue='';
                for(let attempt=0;attempt<2&&!accepted;attempt++){
                    checkAbort(signal);r.attempts++;if(attempt)r.retries++;
                    try{
                        const input=attempt?m.recoveryPrompt(meta,Math.min(limit,224)).text:m.render(meta,limit).text;
                        const out=await generate(model,input,attempt?Math.min(limit,224):limit,signal);
                        issue=m.invalidTurn(out.text,meta)||'';
                        if(out.metrics.streamFinished&&!issue&&ReaderFlow.complete(out.text))accepted=out.text;
                        else if(out.metrics.streamFinished)accepted=m.validPrefix(out.text,meta)||'';
                        if(accepted&&StoryQuality.words(accepted)<12){r.short++;accepted='';}
                        if(issue==='repeated the opening or earlier narration')r.repeat++;
                        meta.retryReason=issue||'incomplete or too short';
                    }catch(e){checkAbort(signal);issue=reason(e);meta.retryReason='connection or incomplete response';}
                }
                r.turns++;let pair=null;
                if(accepted){
                    const b=msg('b'+i,accepted);history.push(b);r.history.push(a,b);r.accepted++;r.words+=StoryQuality.words(accepted);r.stageCounts[stage]++;consecutive=0;
                    pair=[a,b];
                }else{history.pop();r.rejected++;consecutive++;r.rejectionReasons=r.rejectionReasons||{};const why=issue?m.progressionCode(issue):'short-or-incomplete';r.rejectionReasons[why]=(r.rejectionReasons[why]||0)+1;}
                // Every eight accepted scenes use a distinct evaluator request.
                // This is a model-based diagnostic rubric, not a literary award or objective quality score.
                if(accepted&&(r.accepted%8===0||r.words>=target))await judgeArc(model,signal,r,opening,history,player);
                r.elapsedMs=beforeMs+ms(now()-start);
                if(db){r.checkpointSaved=true;await StoryQuality.checkpoint(db,r,pair);}
                // A compact progress result is exported even if the device later
                // closes the WebView; the raw synthetic history remains separate.
                if(extended){last.enduranceProgress=StoryQuality.metrics(r);persist();}
                await wait();
            }
            const metrics=StoryQuality.metrics(r),ok=r.words>=target&&r.rejected===0&&r.qualitySamples>0&&r.qualityFailed===0&&!r.qualityUnscored;
            return status(ok?'pass':'fail',r.words>=target?(ok?'Reading target reached; sampled quality checks passed.':'Reading target reached, but quality checks failed or could not be scored.'):'Reading target not reached; the run failed or stopped at its bounded attempt limit. Continue the endurance test to resume from its checkpoint.',metrics);
        }finally{if(db)db.close();}
    }
    async function row(id,fn,signal){
        checkAbort(signal);setStatus('Running '+names[id]+'…');await wait();
        const t=now();let result;
        try{checkAbort(signal);result=await fn();checkAbort(signal);}
        catch(e){
            const r=reason(e),code=safeCodes.has(e?.diagnosticCode)?e.diagnosticCode:null;
            const message=e?.name==='BenchmarkModelChanged'?'Running model changed. The previous comparison was not overwritten. Restart the benchmark.':e?.name==='LocalModelRequired'?'Supported 3B, 4B or 8B model required. Stop the old server and use the included model profile setup script.':r==='cancelled'?'Test stopped by user.':r==='timeout'?'Timed out; check server status or device performance.':code?'Check failed: '+code+'.':Number.isInteger(e?.httpStatus)?'Local server returned HTTP '+e.httpStatus+'.':id==='connection'?'Cannot reach a loaded KoboldCPP model. Start Termux and check that 127.0.0.1:5001 is running.':'Test could not complete ('+r+').';
            result=status(r==='cancelled'?'cancelled':'fail',message,code?{code}:{category:r});
        }
        last.results.push({id,title:names[id],durationMs:ms(now()-t),...result});persist();render();
        checkAbort(signal);
        return result;
    }
    async function run(mode,options={}){
        if(running)return;
        running=true;activeLocalModel=null;serverContext=null;serverContextSource='unverified';controller=new AbortController();const signal=controller.signal,requested=plan(mode);
        last={schema:1,appVersion:VERSION,mode,startedAt:new Date().toISOString(),state:'running',device:device(),settings:settings(),requested,results:[]};
        persist();render();let release,model;
        const blocked=()=>status('fail','Cannot run live request: local connection or queue reservation failed.');
        try{
            if(mode!=='endurance'&&mode!=='comparison'&&mode!=='localBenchmark')for(const [id,fn] of Object.entries({ui:checkUi,layout:checkLayout,composer:checkComposer,choiceInteraction:checkChoiceInteraction,savedStory:()=>checkSavedStory(signal),rotation:()=>checkRotation(signal),fullscreen:()=>checkFullscreen(signal),imagePipeline:()=>checkImagePipeline(signal),offline:()=>checkOffline(signal),storage:()=>checkStorage(signal),agents:checkAgents,scheduler:()=>checkScheduler(signal),text:checkText,choices:checkChoices,progression:checkProgression,memory:()=>checkMemory(mode!=='quick',signal,setStatus),promptAudit:checkPromptAudit,mapGrounding:checkMapGrounding}))await row(id,fn,signal);
            if(mode!=='quick')await row('reservation',async()=>{release=await MobileAgents.reserveDiagnostics(signal,t=>setStatus('Waiting for current story/model work ('+t+' s). Optional agents are paused…'));return status('pass','Model queue reserved; existing story work completed, optional agents deferred.',MobileAgents.snapshot());},signal);
            await row('connection',async()=>{if(mode!=='quick'&&!release)return blocked();const r=await connect(signal);model=r.model;return r.result;},signal);
            last.settings=settings();await row('context',checkContext,signal);
            if(mode==='endurance'){
                await row('endurance',()=>release&&model?fastEndurance(model,signal,{target:options.target}):blocked(),signal);
            }else if(mode==='localBenchmark'){
                await row('localBenchmark',()=>release&&model?recordLocalBenchmark(model,signal):blocked(),signal);
            }else if(mode==='comparison'){
                await row('comparison',()=>release&&model?compareProviders(model,signal,options):blocked(),signal);
            }else if(mode!=='quick'){
                await row('benchmark',async()=>{if(!release||!model)return blocked();const o=await generate(model,'Write an original short scene in 3 short complete sentences. A traveler finds a brass key in an empty train station. Continue the scene, without lists or commentary.',128,signal);await countTokens(o,signal);const complete=ReaderFlow.complete(o.text);return status(complete&&o.metrics.streamFinished?'pass':'fail','Local response checked for stream completion and complete ending.',{...o.metrics,completeEnding:complete});},signal);
                await row('liveChoices',async()=>{if(!release||!model)return blocked();const o=await generate(model,'A traveler finds a brass key in an empty station. Give exactly four different short actions the traveler can choose next. Return a JSON array of 4 strings. Each must be an action only, without explanation.',96,signal);const choices=ReaderFlow.parseChoices(o.text,o.metrics.finishReason==='length');return status(choices.length===4?'pass':'fail','Model supplied '+choices.length+' usable actions out of four.',{validChoices:choices.length,totalMs:o.metrics.totalMs,finishReason:o.metrics.finishReason,streamFinished:o.metrics.streamFinished});},signal);
                await row('liveProgression',()=>release&&model?liveProgression(model,signal):blocked(),signal);
                await row('liveAgents',()=>release&&model?liveAgents(model,signal):blocked(),signal);
                await row('longContext',async()=>{if(!release||!model)return blocked();if(serverContextSource!=='allocated'||![4096,8192,16384,32768].includes(serverContext))return status('warn','Allocated capacity unavailable or outside supported test sizes.');const result=await contextProbe(model,signal,{provider:'local-benchmark',expectedId:activeLocalModel.id,contextTokens:serverContext});return status(result.status==='unverified'?'warn':result.status,'Measured token occupancy and retrieval of three facts distributed through synthetic records.',result);},signal);
                await row('liveMap',()=>release&&model?liveMap(model,signal):blocked(),signal);
                await row('storyArc',()=>release&&model?liveArc(model,signal):blocked(),signal);

            }
            last.state='completed';
        }catch(e){last.state=signal.aborted?'cancelled':'interrupted';}
        finally{
            try{release?.();}catch{}
            if(mode==='comparison')options.key='';
            for(const id of requested)if(!last.results.some(r=>r.id===id))last.results.push({id,title:names[id],durationMs:0,...status(signal.aborted?'cancelled':'fail',signal.aborted?'User stopped the suite before this check.':'Suite interrupted before this check could run.')});
            last.finishedAt=new Date().toISOString();running=false;controller=null;persist();render();setStatus(last.state==='completed'?'All requested tests have results. Export or copy the report.':'Test suite stopped. Every requested check has an explicit result.');
        }
    }
    function setStatus(message){if($('status'))$('status').textContent=message;}
    const niceMetrics=metrics=>Object.entries(metrics||{}).map(([k,v])=>v===null||typeof v==='object'?'':k.replace(/([A-Z])/g,' $1').replace(/^./,s=>s.toUpperCase())+': '+(typeof v==='number'?v.toLocaleString():String(v))).filter(Boolean).join(' · ');
    function render(){
        if(!modal)return;
        const rows=$('results');rows.replaceChildren();
        const summary=resultSummary(last);
        $('summary').textContent=last?summary.pass+' passed · '+summary.warn+' warnings · '+summary.fail+' failed · '+summary.cancelled+' cancelled'+(last.state==='interrupted'?' · previous run interrupted':last.state==='cancelled'?' · stopped':''):'No tests run yet.';
        for(const row of last?.results||[]){
            const item=document.createElement('div');item.className='ed-result';
            const header=document.createElement('div');header.className='ed-result-head';
            const name=document.createElement('span');name.className='ed-result-name';name.textContent=row.title;
            const tag=document.createElement('span');tag.className='ed-tag';tag.dataset.status=row.status;tag.textContent=row.status;
            const detail=document.createElement('p');detail.textContent=row.detail;
            header.append(name,tag);item.append(header,detail);
            if(row.id==='comparison'){for(const [label,provider] of [['Local KoboldCPP',row.metrics?.local],['OpenRouter',row.metrics?.cloud]]){if(!provider)continue;const line=document.createElement('p');line.className='ed-muted';line.textContent=label+': '+niceMetrics(provider);item.append(line);}}
            const metrics=niceMetrics(row.metrics);if(metrics){const line=document.createElement('p');line.className='ed-muted';line.textContent=metrics;item.append(line);}
            rows.append(item);
        }
        const total=plan(last?.mode||'quick').length;$('progress').max=total;$('progress').value=last?.results.length||0;
        $('local-benchmark').disabled=running;$('quick').disabled=running;$('full').disabled=running;$('endurance').disabled=running;$('short-endurance').disabled=running;$('compare').disabled=running;$('load-models').disabled=running;$('cloud-key').disabled=running;$('cloud-model').disabled=running;$('stop').disabled=!running;$('close').disabled=running;
        $('copy').disabled=running;$('export').disabled=running;
        const table=$('local-benchmark-results');table.replaceChildren();
        for(const key of ['fast','balanced','storytelling'])for(const context of (Object.values(localBench).filter(r=>r?.metrics?.profile===key).map(r=>r.metrics.contextTokens).sort((a,b)=>a-b).length?Object.values(localBench).filter(r=>r?.metrics?.profile===key).map(r=>r.metrics.contextTokens).sort((a,b)=>a-b):[4096])){
            const p=AndroidFree.localProfiles[key],record=localBench[key+':'+context],box=document.createElement('div');box.className='ed-result';
            const title=document.createElement('strong');title.textContent=p.label+' · '+p.name+' · '+context.toLocaleString()+' tokens';box.append(title);
            const line=document.createElement('p');line.className='ed-muted';line.textContent=record?.metrics?record.metrics.passed+'/'+record.metrics.totalTurns+' actions accepted · '+(record.metrics.wordsPerSecond??'n/a')+' words/s · '+record.metrics.acceptedWords+' words · '+new Date(record.recordedAt).toLocaleString():'Not tested yet.';box.append(line);
            if(record?.metrics){
                const m=record.metrics,score=m.qualitySelfReview;
                const extra=document.createElement('p');extra.className='ed-muted';extra.textContent='First-attempt passes: '+(m.station.firstAttemptPasses+m.narrative.firstAttemptPasses)+'/'+m.totalTurns+' · Retries: '+(m.station.attempts+m.narrative.attempts-m.totalTurns)+' · Salvaged: '+(m.station.salvagedTurns+m.narrative.salvagedTurns)+' · Self-review: '+(score?.scored?Object.entries(score.results).map(([k,v])=>k+' '+(v?'✓':'✗')).join(', '):'unscored');box.append(extra);
                const recall=document.createElement('p');recall.className='ed-muted';recall.textContent='Measured long-context recall: '+(m.recall?.status||'not measured')+' · '+(m.recall?.promptTokens??'unknown')+' prompt tokens';box.append(recall);
            }
            if(record?.samples?.length){const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Read synthetic story samples';details.append(summary);for(const sample of record.samples){
                const a=document.createElement('strong');a.textContent=sample.action;const result=document.createElement('p');result.textContent=sample.result||'No accepted result (fixture reset).';details.append(a,result);
            }box.append(details);}
            table.append(box);
        }
        const n=runtime.requests.length,errors=runtime.errors.length;
        const recent=runtime.requests.filter(x=>x.outcome==='success').map(x=>x.elapsedMs).sort((a,b)=>a-b);
        const median=recent.length?recent[Math.floor(recent.length/2)]:null;
        const latest=runtime.requests.at(-1);
        $('monitor').textContent=n+' recent local model requests · '+errors+' WebView error events.'+(median===null?'':' Median successful request: '+(median/1000).toFixed(2)+' s (including queue).')+(latest?' Last request: '+latest.agent+', '+latest.outcome+', '+(latest.elapsedMs/1000).toFixed(2)+' s total (queue '+(latest.queueMs/1000).toFixed(2)+' s, execution '+(latest.executionMs/1000).toFixed(2)+' s).':'');
        const usage=runtime.contexts.at(-1);if(usage)$('monitor').textContent+=' Last story prompt: '+usage.promptTokens+' '+usage.source+' tokens + '+usage.reservedOutputTokens+' reserved output + '+usage.templateReserve+' template reserve / '+usage.contextTokens+' allocated. Sections (characters): '+niceMetrics(usage.sections);
    }
    function close(){if(running)return;modal?.close();modal?.remove();modal=null;}
    function exportJSON(){
        const blob=new Blob([JSON.stringify(report(),null,2)],{type:'application/json'});
        const a=document.createElement('a');a.download='EllipsisLM-diagnostics-'+new Date().toISOString().slice(0,10)+'.json';a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),120000);
        setStatus('Choose a save location in the Android file picker, then send the report to ChatGPT.');
    }
    async function copyJSON(){
        const text=JSON.stringify(report(),null,2);
        try{if(window.EllipsisNative)await AndroidFree.call('copy',{text});else await navigator.clipboard.writeText(text);setStatus('Report copied. Paste it into ChatGPT.');}
        catch{setStatus('Clipboard unavailable. Use Export report instead.');}
    }
    function open(){
        if(modal?.open){render();return;}
        const d=document.createElement('dialog');d.id='ell-diagnostics';d.setAttribute('aria-labelledby','ed-title');
        d.innerHTML='<div class="ed-shell"><header class="ed-header"><div><h2 id="ed-title">Diagnostics &amp; Testing</h2><p>EllipsisLM 3.4 · local &amp; optional free cloud</p></div><button type="button" id="ed-close">Close</button></header><div class="ed-body"><p class="ed-muted">Test the Android app without changing your stories or settings. Only synthetic prompts go to local KoboldCPP unless you explicitly run the free cloud comparison. No story uploads. The comparison records the selected public cloud model ID.</p><div class="ed-controls"><button type="button" id="ed-quick" class="ed-primary">Quick tests</button><button type="button" id="ed-full">Run all tests</button><button type="button" id="ed-endurance" class="ed-full">Fast 100-hour story (resume)</button><select id="ed-endurance-target" aria-label="Short endurance word target"><option value="1000">1,000 words</option><option value="10000">10,000 words</option><option value="100000">100,000 words</option></select><button type="button" id="ed-short-endurance">Run shorter endurance (resume)</button><button type="button" id="ed-stop" class="ed-full" disabled>Stop tests</button></div><p class="ed-muted">Run all tests automatically checks the interface, storage, story engine, queue, million-word memory and live local AI. It waits for active story work and pauses optional agents. Keep Termux running. A full test includes an original live story arc and may take several minutes. The fast 100-hour option skips the other tests and generates longer blocks with inline next actions (or scripted action probes) and short continuity prompts. It targets 1.2 million accepted narrative words (200 reading words/min), reports words/sec and remaining-time estimate, checks sampled quality and saves isolated checkpoints. Stop and resume anytime. It still requires many actual hours. Keep the device powered and Termux running; background Android suspension may interrupt it. It is not a guarantee of literary quality.</p><section><h3>Compare local models</h3><p class="ed-muted">Run the same two original scenarios (eight action turns) with the model currently running in Termux. Stop and switch models in Termux, then run again. Use the same model at 4096, 8192 and 16384 tokens (32768 optional; Stheno up to 8192). Results persist separately by model and allocated context. Version 3.3 results remain stored separately, not comparable to this stricter test. A measured long-context recall probe fills about 68% of the allocated context; larger tests can take several minutes. Story actions use identical temperature and output budget. Synthetic story samples are readable here, but excluded from report exports. Self-review is not an independent quality score.</p><button type="button" class="ed-primary" id="ed-local-benchmark">Test running local model</button><div id="ed-local-benchmark-results"></div></section><section><h3>Compare local and free cloud AI</h3><p class="ed-muted">Optional: the same original four-turn test on your local model and an exact zero-price OpenRouter model. Free limits apply. No paid fallback. When comparing another model within 15 minutes, reuse the same local result unless you request a fresh run. The key stays in this session and is not included in reports.</p><input type="password" id="ed-cloud-key" aria-label="OpenRouter free API key" placeholder="OpenRouter API key" autocomplete="off"><button type="button" id="ed-load-models">Load zero-price models</button><select id="ed-cloud-model" aria-label="Free cloud model"><option value="">Load models first</option></select><label><input type="checkbox" id="ed-fresh-local"> Rerun local benchmark</label><button type="button" id="ed-compare">Compare models</button></section><progress id="ed-progress" class="ed-progress" value="0" max="9"></progress><p id="ed-status" role="status" aria-live="polite">Ready to test.</p><section><h3 id="ed-summary">No tests run yet.</h3><div id="ed-results"></div></section><section><h3>Session performance monitor</h3><p id="ed-monitor" class="ed-muted"></p><button type="button" id="ed-refresh">Refresh monitor</button></section><p class="ed-muted">Fullscreen uses actual native system bars; other UI checks use WebView fixtures. Native keyboard, physical rotation and airplane mode cannot be triggered here. No manual checklist is required.</p><p class="ed-muted">Report contains test outcomes, model settings, device capability estimates and anonymized error and resource categories. No story text, prompts, credentials, private model paths or generated text. The report identifies the verified local model and keeps aggregate results for all three profiles. Free cloud comparison includes the selected public model ID. The monitor records only queue/execution timing, prompt/output character counts and requested token budgets. Error locations are limited to bundled app script names and line numbers. No Android system logs or thermal readings.</p></div><footer class="ed-footer"><button type="button" id="ed-copy">Copy report</button><button type="button" id="ed-export" class="ed-primary">Export report</button></footer></div>';
        modal=d;document.body.append(d);
        $('local-benchmark').onclick=()=>run('localBenchmark');$('close').onclick=close;$('quick').onclick=()=>run('quick');$('full').onclick=()=>run('full');$('endurance').onclick=()=>run('endurance');
        $('short-endurance').onclick=()=>run('endurance',{target:Number($('endurance-target').value)});
        $('load-models').onclick=async()=>{if(running)return;$('load-models').disabled=true;try{const pane=modal,models=await timed(null,12000,sg=>EllipsisFreeModels.freeCatalog(sg));if(modal!==pane)return;$('cloud-model').replaceChildren();for(const id of models){const opt=document.createElement('option');opt.value=id;opt.textContent=id;$('cloud-model').append(opt);}setStatus(models.length?models.length+' verified zero-price text models available.':'No verified free models currently available.');}catch(e){setStatus('Could not load free catalogue: '+reason(e));}finally{if($('load-models'))$('load-models').disabled=running;}};
        $('compare').onclick=()=>{const key=$('cloud-key').value.trim(),model=$('cloud-model').value;if(!key||!model){setStatus('Enter your OpenRouter key, load models and select one.');return;}$('cloud-key').value='';run('comparison',{key,model,freshLocal:$('fresh-local').checked});};$('stop').onclick=()=>{controller?.abort();setStatus('Stopping after the current operation…');};
        $('refresh').onclick=render;$('copy').onclick=copyJSON;$('export').onclick=exportJSON;
        d.addEventListener('cancel',e=>{e.preventDefault();close();});
        render();d.showModal();$('close').focus();
    }
    observe();restore();
    return {open,report,run,fastEndurance,compareProviders,checkPromptAudit,checkMapGrounding,recordRequest,recordContext,recordProgression,recordImage,ferryFactIssue,contextProbe,checkAgents,checkContext,checkText,checkChoices,checkProgression,checkMemory,checkStorage,generate,connect,countTokens,resultSummary,stop:()=>controller?.abort()};
})();
