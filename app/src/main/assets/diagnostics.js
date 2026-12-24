/* EllipsisLM 2.3: opt-in, local, non-destructive Android diagnostics.
 * No stories, prompts, response text, API keys, URLs, filenames, stack traces
 * or identifiers are collected. Synthetic prompts only go to 127.0.0.1:5001.
 */
const Diagnostics = (() => {
    'use strict';
    const VERSION='2.3-android', BASE='http://127.0.0.1:5001', KEY='ellipsislm-diagnostics-last-v1';
    const manualItems={layout:'Story layout and scrolling',keyboard:'Keyboard and send button',choices:'Choose an action and write my own',resume:'Reopen an existing saved story',rotate:'Screen rotation / resume',offline:'Read and generate while offline'};
    const scriptNames=['index.html','android-free.js','mobile-edition.js','world-discovery.js','reader-flow.js','mobile-agents.js','generation-options.js','story-memory.js','reader-desk.js','diagnostics.js','pollinations-free.js'];
    const agentNames=['turnAnalysis','stats','journal','knowledge','persona','choices','text','director','event','eventManual','visual','visualManual'];
    const lengths=['normal','short','medium','long','novel'],styles=['normal','prose','roleplay'];
    const epoch=Date.now(),runtime={requests:[],errors:[]};
    const now=()=>performance.now(),ms=n=>Math.max(0,Math.round(n)),wait=()=>new Promise(r=>setTimeout(r,0));
    const status=(state,detail,metrics={})=>({status:state,detail,metrics});
    const fail=(code)=>{const e=new Error('Diagnostic check failed');e.diagnosticCode=code;throw e;};
    const expect=(value,code)=>{if(!value)fail(code);};
    const abort=()=>new DOMException('Cancelled','AbortError');
    const checkAbort=signal=>{if(signal?.aborted)throw abort();};
    const safeEnum=(value,values,fallback='unknown')=>values.includes(value)?value:fallback;
    const finite=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
    const retain=(array,obj)=>{array.push(obj);if(array.length>80)array.shift();};
    const reason=e=>e?.name==='AbortError'?'cancelled':e?.name==='TimeoutError'?'timeout':e?.name==='TypeError'?'network-or-runtime':e?.name==='QuotaExceededError'?'storage-quota':e?.diagnosticCode?'assertion':'error';
    const safeCodes=new Set(['agent-flags','analysis-dependencies','generation-rules','master-chance','length-limits','sentence-ending','complete-prefix','choice-count','choice-cleaning','narrator-perspective','repeated-opening','new-scene','memory-count','archive-lookup','search-lookup','private-exclusion','append-index','history-page','storage-roundtrip','ui-controls','encoding','live-empty','live-stream','model-list']);
    let modal=null,controller=null,last=null,manual={},running=false;
    const $=id=>modal?.querySelector('#ed-'+id);
    function state(){try{return StateManager.getState()||{};}catch{return {};}}
    function settings(){
        const s=state();let profile='unknown',maxOutput=null,finish=null;
        const configuredContext=finite(Number(s.koboldcpp_context_size));
        const appContextCeiling=s.apiProvider==='koboldcpp'?Math.max(1024,Math.min(16384,configuredContext||4096)):null;
        try{profile=safeEnum(MobileEdition.profile(),['fast','balanced','full']);const g=StateManager.data.globalSettings;maxOutput=finite(Number(g.readerMaxTokens||768));finish=g.finishStorySentences!==false;}catch{}
        return {provider:safeEnum(s.apiProvider,['koboldcpp','openrouter','gemini','custom','lmstudio','nanogpt']),profile,responseLength:safeEnum(s.responseLength,lengths,'normal'),responseStyle:safeEnum(s.responseStyle,styles,'normal'),contextTokens:configuredContext,appContextCeiling,serverContextVerified:false,maxStoryOutputTokens:maxOutput,finishSentences:finish,agents:typeof MobileAgents!=='undefined'?MobileAgents.flags(s):{},eventChance:GenerationOptions.chance(s.event_master_probability),visualChance:GenerationOptions.chance(s.visual_master_probability),activeHistoryMessages:Array.isArray(s.chat_history)?s.chat_history.length:0};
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
                const match=stack.slice(0,3000).match(/(?:\/|\b)(index\.html|android-free\.js|mobile-edition\.js|world-discovery\.js|reader-flow\.js|mobile-agents\.js|generation-options\.js|story-memory\.js|reader-desk\.js|diagnostics\.js|pollinations-free\.js):(\d+):(\d+)/);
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
            outcome:safeEnum(data.outcome,['success','cancelled','timeout','network-or-runtime','error'],'error'),
            elapsedMs:n(data.elapsedMs),queueMs:n(data.queueMs),executionMs:n(data.executionMs),
            promptCharacters:n(data.promptCharacters),outputCharacters:n(data.outputCharacters),requestedMaxTokens:n(data.requestedMaxTokens)
        });
    }
    function resultSummary(report){
        const counts={pass:0,warn:0,fail:0,skip:0,cancelled:0};
        for(const row of report?.results||[])if(row.status in counts)counts[row.status]++;
        return counts;
    }
    function persist(){
        try{localStorage.setItem(KEY,JSON.stringify({report:last,manual}));}catch{/* Export still works in memory. */}
    }
    function restore(){
        try{
            const saved=JSON.parse(localStorage.getItem(KEY)||'null');
            if(saved?.report?.schema===1&&saved.report.appVersion===VERSION&&Array.isArray(saved.report.results)){
                last=saved.report;if(last.state==='running')last.state='interrupted';
            }
            for(const k of Object.keys(manualItems))manual[k]=safeEnum(saved?.manual?.[k],['pass','problem','unchecked'],'unchecked');
            if(last?.state==='interrupted')persist();
        }catch{}
    }
    function report(){
        return {schema:1,appVersion:VERSION,exportedAt:new Date().toISOString(),testRun:last,currentDevice:device(),currentSettings:settings(),manualChecks:Object.fromEntries(Object.keys(manualItems).map(k=>[k,manual[k]||'unchecked'])),runtimeSinceWebViewOpen:{requestTimings:runtime.requests.slice(),errorCategories:runtime.errors.slice()},limitations:['Synthetic engine checks are not a full live story playthrough.','Memory stress uses isolated in-memory history and separate small IndexedDB smoke test; it does not write a million words to your story database.','Local AI benchmark is a fixed synthetic prompt, not a long-context generation.','WebView memory and processor information may be unavailable; it does not measure phone temperature, battery drain or total RAM.','Native crashes and Android system logs are not captured.']};
    }
    function checkUi(){
        const ids=['chat-window','chat-input','primary-action-btn','regen-btn','response-options-container','mobile-menu','diagnostics-menu','diagnostics-settings','story-library-modal','graphite-reader-rail','reader-desk-trigger','settings-modal','dm-inbox-btn'];
        expect(ids.every(id=>document.querySelectorAll('#'+id).length===1),'ui-controls');
        return status('pass','Required controls and story anchors are present.',{controls:ids.length});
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
        if(config.provider!=='koboldcpp')return status('skip','Context ceiling check applies to local KoboldCPP.');
        const actual=config.contextTokens,ceiling=config.appContextCeiling;
        const metrics={configuredContextTokens:actual,appContextCeiling:ceiling,serverContextVerified:false};
        if(actual!==null&&actual>ceiling)return status('warn','Configured context exceeds the app’s current story-prompt ceiling. Match it to the KoboldCPP launcher context; server context was not queried.',metrics);
        return status('pass','Configured context is within the app ceiling. Confirm the value matches your KoboldCPP server launch setting.',metrics);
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
        return status('pass','Synthetic repeated-intro and player-voice takeover are detected; new scene accepted.');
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
        const data=await timed(signal,8000,async sg=>{
            const res=await fetch(BASE+'/v1/models',{signal:sg});
            if(!res.ok)throw Object.assign(new Error(),{httpStatus:res.status});
            return res.json();
        });
        const models=Array.isArray(data?.data)?data.data:[];
        const model=models.find(x=>typeof x.id==='string'&&x.id.trim()&&x.id.length<=512);
        expect(model,'model-list');
        return {model:model.id,result:status('pass','KoboldCPP returned a model on this phone.',{latencyMs:ms(now()-start),models:models.length})};
    }
    async function generate(model,prompt,max,signal,fetcher=fetch){
        const start=now();
        return timed(signal,100000,async sg=>{
            const res=await fetcher(BASE+'/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,messages:[{role:'user',content:prompt}],temperature:.15,max_tokens:max,max_completion_tokens:max,stream:true}),signal:sg});
            if(!res.ok)throw Object.assign(new Error(),{httpStatus:res.status});
            let text='',first=null,finish='unknown',usage=null,ended=false,stream=false,reasoningChars=0;
            const consume=packet=>{
                const choice=packet?.choices?.[0]||{},delta=choice.delta||choice.message||{};
                const chunk=typeof delta.content==='string'?delta.content:'',reasoning=typeof delta.reasoning_content==='string'?delta.reasoning_content:'';
                if(chunk||reasoning){if(first===null)first=now();text+=chunk;reasoningChars+=reasoning.length;}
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
            return {text,metrics:{streamed:stream,streamFinished:ended||finish!=='unknown',firstOutputMs:first===null||!stream?null:ms(first-start),totalMs,outputCharacters:text.length,reasoningCharacters:reasoningChars,completionTokens:usage,tokenCountSource:usage===null?'unavailable':'server-usage',tokensPerSecond:usage!==null&&totalMs>0?Math.round(usage*10000/totalMs)/10:null,charactersPerSecond:totalMs>0?Math.round(text.length*1000/totalMs):null,finishReason:finish}};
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
            if(n!==null&&Number.isInteger(n)&&n>0&&n<=10000){output.metrics.completionTokens=n;output.metrics.tokenCountSource='output-retokenized-estimate';output.metrics.tokensPerSecond=output.metrics.totalMs>0?Math.round(n*10000/output.metrics.totalMs)/10:null;}
        }catch(e){checkAbort(signal);}
    }
    function liveBusy(){try{return !!(MobileAgents.busy||MobileAgents.queue.length||NarrativeController.RUNTIME.activeRequestAbortController||UIManager.RUNTIME.streamingInterval);}catch{return true;}}
    const names={ui:'Interface controls',storage:'Local storage',agents:'Agent and generation rules',context:'Context configuration',text:'Sentence completion & encoding',choices:'CYOA cleanup',progression:'Story progression',memory:'Story memory',connection:'KoboldCPP connection',benchmark:'Live AI speed & response',liveChoices:'Live AI choice generation'};
    async function row(id,fn,signal){
        checkAbort(signal);setStatus('Running '+names[id]+'…');await wait();
        const t=now();let result;
        try{checkAbort(signal);result=await fn();checkAbort(signal);}
        catch(e){
            const r=reason(e),code=safeCodes.has(e?.diagnosticCode)?e.diagnosticCode:null;
            const message=r==='cancelled'?'Test stopped by user.':r==='timeout'?'Timed out; check server status or device performance.':code?'Check failed: '+code+'.':Number.isInteger(e?.httpStatus)?'Local server returned HTTP '+e.httpStatus+'.':id==='connection'?'Cannot reach a loaded KoboldCPP model. Start Termux and check that 127.0.0.1:5001 is running.':'Test could not complete ('+r+').';
            result=status(r==='cancelled'?'cancelled':'fail',message,code?{code}:{category:r});
        }
        last.results.push({id,title:names[id],durationMs:ms(now()-t),...result});persist();render();
        checkAbort(signal);
        return result;
    }
    async function run(mode){
        if(running)return;
        running=true;controller=new AbortController();const signal=controller.signal;
        last={schema:1,appVersion:VERSION,mode,startedAt:new Date().toISOString(),state:'running',device:device(),settings:settings(),results:[]};
        persist();render();
        try{
            await row('ui',checkUi,signal);
            await row('storage',()=>checkStorage(signal),signal);
            await row('agents',checkAgents,signal);
            await row('context',checkContext,signal);
            await row('text',checkText,signal);
            await row('choices',checkChoices,signal);
            await row('progression',checkProgression,signal);
            await row('memory',()=>checkMemory(mode==='full',signal,setStatus),signal);
            if(liveBusy()){
                await row('connection',()=>status('skip','Story generation or another model task is active. Wait for it to finish and rerun.'),signal);
                if(mode==='full'){await row('benchmark',()=>status('skip','Wait for the story/model queue to be idle.'),signal);await row('liveChoices',()=>status('skip','Wait for the story/model queue to be idle.'),signal);}
            }else{
                // Reserve scheduler only while the explicit diagnostic local requests
                // run. Any newly queued story jobs resume unchanged afterward.
                MobileAgents.busy=true;
                try{
                    let model;
                    await row('connection',async()=>{const r=await connect(signal);model=r.model;return r.result;},signal);
                    if(mode==='full'){
                        await row('benchmark',async()=>{
                            if(!model)return status('skip','KoboldCPP connection did not pass.');
                            const output=await generate(model,'Write an original short scene in 3 short complete sentences. A traveler finds a brass key in an empty train station. Continue the scene, without lists or commentary.',128,signal);
                            await countTokens(output,signal);
                            const complete=ReaderFlow.complete(output.text);const m=output.metrics;
                            return status(complete&&m.streamFinished?'pass':'warn',complete&&m.streamFinished?'Local response received with a complete ending.':'Local response received, but the ending or stream may be incomplete.',{...m,completeEnding:complete});
                        },signal);
                        await row('liveChoices',async()=>{
                            if(!model)return status('skip','KoboldCPP connection did not pass.');
                            const output=await generate(model,'A traveler finds a brass key in an empty station. Give exactly four different short actions the traveler can choose next. Return a JSON array of 4 strings. Each must be an action only, without explanation.',96,signal);
                            const choices=ReaderFlow.parseChoices(output.text,output.metrics.finishReason==='length');
                            return status(choices.length===4?'pass':'warn',choices.length===4?'Model supplied four valid distinct actions.':'Model supplied '+choices.length+' usable actions out of four; fallback choices may be needed.',{validChoices:choices.length,totalMs:output.metrics.totalMs,finishReason:output.metrics.finishReason,streamFinished:output.metrics.streamFinished});
                        },signal);
                    }
                }finally{MobileAgents.busy=false;MobileAgents.schedule();}
            }
            last.state='completed';
        }catch(e){last.state=signal.aborted?'cancelled':'interrupted';}
        finally{last.finishedAt=new Date().toISOString();running=false;controller=null;persist();render();setStatus(last.state==='completed'?'Tests completed. Review results, then export or copy the report.':last.state==='cancelled'?'Stopped. Completed results are available to export.':'Interrupted. Export the available results.');}
    }
    function setStatus(message){if($('status'))$('status').textContent=message;}
    const niceMetrics=metrics=>Object.entries(metrics||{}).map(([k,v])=>v===null||typeof v==='object'?'':k.replace(/([A-Z])/g,' $1').replace(/^./,s=>s.toUpperCase())+': '+(typeof v==='number'?v.toLocaleString():String(v))).filter(Boolean).join(' · ');
    function render(){
        if(!modal)return;
        const rows=$('results');rows.replaceChildren();
        const summary=resultSummary(last);
        $('summary').textContent=last?summary.pass+' passed · '+summary.warn+' warnings · '+summary.fail+' failed · '+summary.skip+' skipped'+(last.state==='interrupted'?' · previous run interrupted':last.state==='cancelled'?' · stopped':''):'No tests run yet.';
        for(const row of last?.results||[]){
            const item=document.createElement('div');item.className='ed-result';
            const header=document.createElement('div');header.className='ed-result-head';
            const name=document.createElement('span');name.className='ed-result-name';name.textContent=row.title;
            const tag=document.createElement('span');tag.className='ed-tag';tag.dataset.status=row.status;tag.textContent=row.status;
            const detail=document.createElement('p');detail.textContent=row.detail;
            header.append(name,tag);item.append(header,detail);
            const metrics=niceMetrics(row.metrics);if(metrics){const line=document.createElement('p');line.className='ed-muted';line.textContent=metrics;item.append(line);}
            rows.append(item);
        }
        const total=last?.mode==='full'?11:9;$('progress').max=total;$('progress').value=last?.results.length||0;
        $('quick').disabled=running;$('full').disabled=running;$('stop').disabled=!running;$('close').disabled=running;
        $('copy').disabled=running;$('export').disabled=running;
        const n=runtime.requests.length,errors=runtime.errors.length;
        const recent=runtime.requests.filter(x=>x.outcome==='success').map(x=>x.elapsedMs).sort((a,b)=>a-b);
        const median=recent.length?recent[Math.floor(recent.length/2)]:null;
        const latest=runtime.requests.at(-1);
        $('monitor').textContent=n+' recent local model requests · '+errors+' WebView error events.'+(median===null?'':' Median successful request: '+(median/1000).toFixed(2)+' s (including queue).')+(latest?' Last request: '+latest.agent+', '+latest.outcome+', '+(latest.elapsedMs/1000).toFixed(2)+' s total (queue '+(latest.queueMs/1000).toFixed(2)+' s, execution '+(latest.executionMs/1000).toFixed(2)+' s).':'');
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
        d.innerHTML='<div class="ed-shell"><header class="ed-header"><div><h2 id="ed-title">Diagnostics &amp; Testing</h2><p>EllipsisLM 2.3 · on-device checks</p></div><button type="button" id="ed-close">Close</button></header><div class="ed-body"><p class="ed-muted">Test the Android app without changing your stories or settings. Only synthetic prompts go to local KoboldCPP. No cloud requests or automatic uploads.</p><div class="ed-controls"><button type="button" id="ed-quick" class="ed-primary">Quick tests</button><button type="button" id="ed-full">Run all tests</button><button type="button" id="ed-stop" class="ed-full" disabled>Stop tests</button></div><p class="ed-muted">Run all tests adds a 1-million-word memory stress test and two small live AI requests. Keep Termux running and let any story generation finish first. This can take a few minutes on slower phones.</p><progress id="ed-progress" class="ed-progress" value="0" max="9"></progress><p id="ed-status" role="status" aria-live="polite">Ready to test.</p><section><h3 id="ed-summary">No tests run yet.</h3><div id="ed-results"></div></section><section><h3>Session performance monitor</h3><p id="ed-monitor" class="ed-muted"></p><button type="button" id="ed-refresh">Refresh monitor</button></section><section><h3>Check on your phone</h3><p class="ed-muted">Mark each as working or a problem after testing it yourself.</p><div id="ed-manual"></div></section><p class="ed-muted">Report contains test outcomes, model settings, device capability estimates and anonymized error and resource categories. No story text, prompts, credentials, model filename or generated text. The monitor records only queue/execution timing, prompt/output character counts and requested token budgets. Error locations are limited to bundled app script names and line numbers. No Android system logs or thermal readings.</p></div><footer class="ed-footer"><button type="button" id="ed-copy">Copy report</button><button type="button" id="ed-export" class="ed-primary">Export report</button></footer></div>';
        modal=d;document.body.append(d);
        for(const [key,label] of Object.entries(manualItems)){
            const line=document.createElement('label');line.className='ed-manual';
            const text=document.createElement('span');text.textContent=label;
            const select=document.createElement('select');select.setAttribute('aria-label',label);
            for(const [value,title] of [['unchecked','Not checked'],['pass','Works'],['problem','Problem']]){const opt=document.createElement('option');opt.value=value;opt.textContent=title;select.append(opt);}
            select.value=manual[key]||'unchecked';select.onchange=()=>{manual[key]=select.value;persist();};line.append(text,select);$('manual').append(line);
        }
        $('close').onclick=close;$('quick').onclick=()=>run('quick');$('full').onclick=()=>run('full');$('stop').onclick=()=>{controller?.abort();setStatus('Stopping after the current operation…');};
        $('refresh').onclick=render;$('copy').onclick=copyJSON;$('export').onclick=exportJSON;
        d.addEventListener('cancel',e=>{e.preventDefault();close();});
        render();d.showModal();$('close').focus();
    }
    observe();restore();
    return {open,report,run,recordRequest,checkAgents,checkContext,checkText,checkChoices,checkProgression,checkMemory,checkStorage,generate,connect,countTokens,resultSummary,stop:()=>controller?.abort()};
})();
