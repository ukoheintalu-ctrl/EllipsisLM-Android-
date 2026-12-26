/* Local inference scheduler: independent opt-in agents, one Kobold request at a time. */
const MobileAgents = {
    queue: [], busy: false, periodic: new Map(), periodicRunning:new Set(), active:null, diagnosticPending:false, diagnosticLock:false, holdUntil:0, deferredCount:0,
    state() { return StateManager.getState(); },
    key(s=this.state()) { return String(s?.storyId||s?.id||'')+':'+String(s?.narrativeId||''); },
    flags(s) { return {analysis:s.enableAnalysis!==false,stats:s.enableStats===true,journal:s.enableJournal!==false,knowledge:s.enableAutoStaticKnowledge!==false,persona:s.enableLivingPersona===true,choices:s.enableResponseOptions===true,text:s.enableTextMode!==false,director:s.swarmMode===true}; },
    enabled(s,agent) { const f=this.flags(s); return agent==='turnAnalysis' ? f.analysis||f.stats||f.journal : agent==='event'?GenerationOptions.chance(s.event_master_probability)>0:agent==='visual'||agent==='visualManual'?GenerationOptions.visualEnabled(s,agent==='visualManual'):!agent || f[agent]!==false; },
    current(key,agent) { const s=this.state(); return !!s && this.key(s)===key && this.enabled(s,agent); },
    publicMessages(history) { return (history||[]).filter(m=>m&&m.type==='chat'&&!m.isHidden&&!m.exclusive_to_char_id); },
    recentPublic(history,limit=6){
        const result=[],h=history||[];for(let i=h.length-1;i>=0&&result.length<limit;i--){
            const m=h[i];if(m&&m.type==='chat'&&!m.isHidden&&!m.exclusive_to_char_id)result.push(m);
        }
        return result.reverse();
    },
    clock() { return typeof performance!=='undefined'&&typeof performance.now==='function'?performance.now():Date.now(); },
    recordTiming(j,started,outcome,options,result) {
        // Diagnostic telemetry is strictly numeric/category-only and never affects scheduling.
        try {
            if(typeof Diagnostics==='undefined'||typeof Diagnostics.recordRequest!=='function')return;
            const elapsed=Math.max(0,this.clock()-j.queuedAt),queue=started===null?elapsed:Math.max(0,started-j.queuedAt);
            const chars=typeof j.prompt==='string'?j.prompt.length:typeof j.prompt?.text==='string'?j.prompt.text.length:null;
            const output=typeof result==='string'?result.length:typeof result?.text==='string'?result.text.length:null;
            Diagnostics.recordRequest({agent:j.agent,outcome,elapsedMs:elapsed,queueMs:queue,executionMs:started===null?0:Math.max(0,elapsed-queue),promptCharacters:chars,outputCharacters:output,requestedMaxTokens:Number(options?.max_tokens)||null});
        }catch{/* Observability must not affect a story request. */}
    },
    serverContexts:new Map(),
    contextOrigin(s){try{return new URL(s?.koboldcpp_url||'http://127.0.0.1:5001').origin;}catch{return '';}},
    setServerContext(s,n,source='allocated'){if(Number.isInteger(n)&&n>=1024&&n<=1048576)this.serverContexts.set(this.contextOrigin(s),{value:n,source,until:Date.now()+60000});},
    contextLimit(s){
        const parsed=typeof StoryQuality!=='undefined'?StoryQuality.contextValue(s?.koboldcpp_context_size):Number(s?.koboldcpp_context_size);
        const configured=Math.max(1024,Math.min(32768,parsed||4096));
        const known=this.serverContexts.get(this.contextOrigin(s));
        return known?.until>Date.now()&&known.value&&known.source==='allocated'?Math.min(configured,known.value):Math.min(configured,4096);
    },
    async probeContext(s,signal){
        const origin=this.contextOrigin(s);if(!origin||typeof fetch!=='function')return {value:null,source:'unverified'};
        for(const [path,source] of [['/api/extra/true_max_context_length','allocated'],['/api/v1/config/max_context_length','reported']]){
            if(signal?.aborted)throw new DOMException('Aborted','AbortError');
            const ctrl=new AbortController(),cancel=()=>ctrl.abort(),timer=setTimeout(cancel,1600);
            signal?.addEventListener('abort',cancel,{once:true});
            try{const res=await fetch(origin+path,{signal:ctrl.signal});if(res.ok){const data=await res.json(),n=Number(data?.value??data?.max_context_length);if(Number.isInteger(n)&&n>=1024&&n<=1048576){this.setServerContext(s,n,source);return {value:n,source};}}}catch{}finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
        }
        if(signal?.aborted)throw new DOMException('Aborted','AbortError');
        this.serverContexts.set(origin,{value:null,source:'unverified',until:Date.now()+60000});
        return {value:null,source:'unverified'};
    },
    async refreshContext(s,signal){
        const known=this.serverContexts.get(this.contextOrigin(s));
        if(known?.until>Date.now())return known;
        return this.probeContext(s,signal);
    },
    priority(agent){return !agent||['text','director','casting','event','eventManual','visualManual'].includes(agent)?0:agent==='choices'?1:2;},
    storyActive(){
        try{return !!(typeof NarrativeController!=='undefined'&&NarrativeController.RUNTIME?.activeRequestAbortController||typeof UIManager!=='undefined'&&UIManager.RUNTIME?.streamingInterval);}catch{return false;}
    },
    pauseBackground(){
        if(this.active&&this.priority(this.active.job.agent)===2&&!this.active.controller.signal.aborted){
            this.active.preempted=true;this.active.controller.abort();
        }
    },
    noteInteraction(){this.holdUntil=Math.max(this.holdUntil,this.clock()+1800);this.pauseBackground();this.schedule();},
    snapshot(){return {queued:this.queue.length,foregroundQueued:this.queue.filter(j=>this.priority(j.agent)<2).length,activeAgent:this.active?.job.agent|| (this.busy?'story':null),diagnosticPending:this.diagnosticPending,diagnosticLock:this.diagnosticLock,deferredCount:this.deferredCount};},
    async reserveDiagnostics(signal,onWait=()=>{},timeoutMs=240000){
        if(this.diagnosticPending||this.diagnosticLock)throw Error('Diagnostics already reserved');
        this.diagnosticPending=true;this.pauseBackground();this.schedule();
        const started=this.clock();
        try{
            while(this.busy||this.storyActive()||this.queue.some(j=>this.priority(j.agent)<2)){
                if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
                if(this.clock()-started>=timeoutMs)throw new DOMException('Waiting for current story timed out','TimeoutError');
                onWait(Math.round((this.clock()-started)/1000));
                await new Promise(r=>setTimeout(r,150));
            }
            if(signal?.aborted)throw new DOMException('Cancelled','AbortError');
            this.diagnosticLock=true;this.diagnosticPending=false;
            return ()=>{this.diagnosticLock=false;this.holdUntil=Math.max(this.holdUntil,this.clock()+1200);this.schedule();};
        }catch(e){this.diagnosticPending=false;this.schedule();throw e;}
    },
    dispatch(api,prompt,json,signal,silent,options={}) {
        const key=this.key(), agent=options.mobileAgent;
        if(this.priority(agent)<2)this.noteInteraction();
        return new Promise((resolve,reject)=>{
            // Only the latest scene-specific optional work matters. Keep durable knowledge
            // and journal jobs separate: dropping those could lose story facts.
            if(['choices','visual','turnAnalysis'].includes(agent)){
                for(let i=this.queue.length-1;i>=0;i--){
                    const old=this.queue[i];if(old.key!==key||old.agent!==agent)continue;
                    this.queue.splice(i,1);this.recordTiming(old,null,'cancelled',old.options);old.reject(new DOMException('Superseded by newer scene','AbortError'));
                }
            }
            this.queue.push({api,prompt,json,signal,silent,options,key,agent,resolve,reject,queuedAt:this.clock(),scene:agent==='visual'||agent==='choices'||(agent==='turnAnalysis'&&!this.flags(this.state()).stats&&!this.flags(this.state()).journal)?this.sceneKey():null});
            this.schedule();
        });
    },
    sceneKey(){const s=this.state(),h=this.recentPublic(s?.chat_history,1),m=h[0];return m?String(m.id||m.timestamp||'')+':'+String(m.content||'').slice(-80):'';},
    fresh(j){return this.current(j.key,j.agent)&&(j.scene===null||j.scene===undefined||j.scene===this.sceneKey());},
    scheduled:false,timer:null,
    schedule(delay=0) {
        if(this.busy||this.diagnosticLock)return;
        if(this.scheduled){
            if(delay>0)return;
            clearTimeout(this.timer);
        }
        this.scheduled=true;
        this.timer=setTimeout(()=>{this.scheduled=false;this.timer=null;this.drain();},delay);
    },
    async drain() {
        if(this.busy||this.diagnosticLock||!this.queue.length)return;
        // Remove cancelled/stale queued callers, including disabled settings.
        const abort=()=>new DOMException('Request cancelled','AbortError');
        for(let i=this.queue.length-1;i>=0;i--){
            const j=this.queue[i];if(j.signal?.aborted||!this.fresh(j)){
                this.queue.splice(i,1);this.recordTiming(j,null,'cancelled',j.options);j.reject(abort());
            }
        }
        if(!this.queue.length)return;
        let ix=0;for(let i=1;i<this.queue.length;i++)if(this.priority(this.queue[i].agent)<this.priority(this.queue[ix].agent))ix=i;
        const candidate=this.queue[ix];
        if(this.priority(candidate.agent)===2&&(this.diagnosticPending||this.storyActive()||this.clock()<this.holdUntil)){this.schedule(250);return;}
        const j=this.queue.splice(ix,1)[0];
        this.busy=true;
        const started=this.clock(),controller=new AbortController();let opts=j.options;
        const active={job:j,controller,preempted:false};this.active=active;
        const propagate=()=>controller.abort();if(j.signal?.aborted)controller.abort();else j.signal?.addEventListener('abort',propagate,{once:true});
        try {
            const budgets={casting:96,turnAnalysis:320,stats:768,journal:256,knowledge:320,persona:320,choices:192,text:256,event:192,eventManual:192,visual:192,visualManual:192,director:256,map:384,mapNpc:320,mapDetail:384};
            opts={...j.options,mobileSerialized:true};
            if(j.agent&&budgets[j.agent]){
                opts.max_tokens=opts.max_tokens||budgets[j.agent];
                opts.readerAuxiliary=true;
                opts.timeoutMs=opts.timeoutMs||60000;
                opts.skipCharacterStops=true;
            }
            const result=await j.api.callAI(j.prompt,j.json,controller.signal,j.silent,opts);
            if(controller.signal.aborted||!this.fresh(j))throw abort();
            this.recordTiming(j,started,'success',opts,result);j.resolve(result);
        }catch(e){
            if(active.preempted&&!j.signal?.aborted&&this.fresh(j)){
                // Pause rather than lose the optional update. Return it to the
                // idle queue after the interactive turn (single active request).
                this.recordTiming(j,started,'deferred',opts);this.deferredCount++;
                j.queuedAt=this.clock();this.queue.push(j);
                // Give the native HTTP cancellation time to close its stream.
                await new Promise(r=>setTimeout(r,120));
            }else{this.recordTiming(j,started,e?.name==='AbortError'?'cancelled':(e?.name==='TimeoutError'||/timed? out|timeout/i.test(e?.message||''))?'timeout':(e?.name==='TypeError'||/connection|network|failed to fetch/i.test(e?.message||''))?'network-or-runtime':'error',opts);j.reject(e);}
        }finally{
            j.signal?.removeEventListener('abort',propagate);this.active=null;this.busy=false;
            if(this.priority(j.agent)<2)this.holdUntil=Math.max(this.holdUntil,this.clock()+1800);
            this.schedule();
        }
    },
    compactText(value,max=2400){
        const t=String(value||'').trim();if(t.length<=max)return t;
        const gap="\n[earlier detail omitted]\n",head=Math.floor((max-gap.length)*.45),tail=max-gap.length-head;
        return t.slice(0,head)+gap+t.slice(-tail);
    },
    relevantLore(entries,transcript,max=2400){
        const words=new Set((String(transcript||'').toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)||[]));
        const ranked=(entries||[]).filter(e=>e?.content).map((e,i)=>({e,i,score:[...new Set((String(e.title||'')+' '+String(e.content||'').slice(0,1000)).toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)||[])].filter(w=>words.has(w)).length})).sort((a,b)=>b.score-a.score||a.i-b.i);
        let text='';for(const {e} of ranked){const block='Title: '+String(e.title||'').slice(0,100)+'\nContent: '+this.compactText(e.content,400)+'\n\n';if(text.length+block.length>max)continue;text+=block;}
        return text.trim()||'No existing knowledge.';
    },
    journalContext(s) {
        if(!this.flags(s).journal)return '';
        const g=s.gameState||{}, out=[];
        const inv=(g.resources||[]).slice(0,20).map(r=>r.name+': '+r.value).join(', ');
        const quests=(g.journal||[]).filter(q=>q.status==='active').slice(0,8).map(q=>q.title+(q.objective?' — '+q.objective:'')).join('; ');
        const rel=(g.relationships||[]).slice(0,8).map(r=>r.characterName+' '+(r.track||'Affection')+' '+r.value+'%').join(', ');
        if(inv)out.push('Inventory: '+inv);if(quests)out.push('Active quests: '+quests);if(rel)out.push('Relationships: '+rel);
        const notes=(s.journal_entries||[]).slice(-3).map(e=>e.content).filter(Boolean);
        if(notes.length)out.push('Recent journal: '+notes.join('; '));
        return out.join('\n');
    },
    examples(s,c) {
        return (s.chat_history||[]).filter(m=>m&&m.isHidden&&m.type==='chat'&&(!m.exclusive_to_char_id||m.exclusive_to_char_id===c.charToAct.id)).slice(-4)
            .map(m=>(ReactiveStore.getCharacter(m.character_id)?.name||'Character')+': '+String(m.content||'')).join('\n');
    },
    defaultToggle(s,key) {
        if(s[key]!==undefined)return s[key]===true;
        return ['default_enableAnalysis','default_enableAutoStaticKnowledge','default_enableJournal','default_enableTextMode'].includes(key);
    },
    async periodicUpdate(controller) {
        const state=this.state(),key=this.key(state),f=this.flags(state);
        if(!f.knowledge&&!f.journal)return;
        const count=state.messageCounter||0,local=state.apiProvider==='koboldcpp';
        if(!count||this.periodicRunning.has(key))return;
        if(local?count-(this.periodic.get(key)||0)<6:count%6!==0||this.periodic.get(key)===count)return;
        const recent=this.recentPublic(state.chat_history,6);
        if(!recent.length)return;
        // Start after a committed AI scene, never while the player's new action
        // is being saved and foreground generation is about to begin.
        const player=(state.characters||[]).find(c=>c.is_user);
        if(local&&player&&recent.at(-1)?.character_id===player.id)return;
        this.periodic.set(key,count);this.periodicRunning.add(key);
        try{
            const snapshot=controller.createKnowledgeSnapshot(recent.map(m=>m.id));
            const transcript=recent.map(m=>(ReactiveStore.getCharacter(m.character_id)?.name||'Character')+': '+(local?this.compactText(m.content,600):m.content)).join('\n');
            if(f.knowledge) await controller.checkAutoStaticKnowledge(transcript);
            if(this.current(key,'journal')&&f.journal)await controller.checkAutoJournal(transcript);
            if(!this.current(key))return;
            if(['static_entries','narrative_timeline','relationship_matrix','journal_entries'].some(k=>JSON.stringify(state[k]||[])!==JSON.stringify(snapshot.snapshot[k]||[]))){
                state.knowledge_revisions=state.knowledge_revisions||[];state.knowledge_revisions.push(snapshot);ReactiveStore.forceSave();
            }
        }finally{this.periodicRunning.delete(key);}
    }
};
