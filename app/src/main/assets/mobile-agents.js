/* Local inference scheduler: independent opt-in agents, one Kobold request at a time. */
const MobileAgents = {
    queue: [], busy: false, periodic: new Map(),
    state() { return StateManager.getState(); },
    key(s=this.state()) { return String(s?.storyId||'')+':'+String(s?.narrativeId||''); },
    flags(s) { return {analysis:s.enableAnalysis!==false,stats:s.enableStats===true,journal:s.enableJournal!==false,knowledge:s.enableAutoStaticKnowledge!==false,persona:s.enableLivingPersona===true,choices:s.enableResponseOptions===true,text:s.enableTextMode!==false,director:s.swarmMode===true}; },
    enabled(s,agent) { const f=this.flags(s); return agent==='turnAnalysis' ? f.analysis||f.stats||f.journal : agent==='event'?GenerationOptions.chance(s.event_master_probability)>0:agent==='visual'||agent==='visualManual'?GenerationOptions.visualEnabled(s,agent==='visualManual'):!agent || f[agent]!==false; },
    current(key,agent) { const s=this.state(); return !!s && this.key(s)===key && this.enabled(s,agent); },
    publicMessages(history) { return (history||[]).filter(m=>m&&m.type==='chat'&&!m.isHidden&&!m.exclusive_to_char_id); },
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
    dispatch(api,prompt,json,signal,silent,options={}) {
        const key=this.key(), agent=options.mobileAgent;
        return new Promise((resolve,reject)=>{
            this.queue.push({api,prompt,json,signal,silent,options,key,agent,resolve,reject,queuedAt:this.clock()});
            this.schedule();
        });
    },
    scheduled:false,
    schedule() {
        if(this.busy||this.scheduled)return;
        this.scheduled=true;
        setTimeout(()=>{this.scheduled=false;this.drain();},0);
    },
    async drain() {
        if(this.busy||!this.queue.length)return;
        // A foreground request or a player's direct text takes priority over background agents.
        const priority=j=>!j.agent||j.agent==='text'||j.agent==='director'||j.agent==='event'||j.agent==='eventManual'?0:j.agent==='choices'?1:2;
        let ix=0; for(let i=1;i<this.queue.length;i++)if(priority(this.queue[i])<priority(this.queue[ix]))ix=i;
        const j=this.queue.splice(ix,1)[0];
        const abort=()=>new DOMException('Request cancelled','AbortError');
        if(j.signal?.aborted||!this.current(j.key,j.agent)){this.recordTiming(j,null,'cancelled',j.options);j.reject(abort());this.schedule();return;}
        this.busy=true;
        const started=this.clock();let opts=j.options;
        try {
            const budgets={turnAnalysis:384,stats:768,journal:256,knowledge:384,persona:384,choices:192,text:256,event:192,eventManual:192,visual:192,visualManual:192,director:256};
            opts={...j.options,mobileSerialized:true};
            if(j.agent&&budgets[j.agent]){
                opts.max_tokens=opts.max_tokens||budgets[j.agent];
                opts.readerAuxiliary=true;
                opts.timeoutMs=opts.timeoutMs||90000;
                opts.skipCharacterStops=true;
            }
            const result=await j.api.callAI(j.prompt,j.json,j.signal,j.silent,opts);
            if(j.signal?.aborted||!this.current(j.key,j.agent))throw abort();
            this.recordTiming(j,started,'success',opts,result);j.resolve(result);
        }catch(e){this.recordTiming(j,started,e?.name==='AbortError'?'cancelled':e?.name==='TimeoutError'?'timeout':e?.name==='TypeError'?'network-or-runtime':'error',opts);j.reject(e);}finally{this.busy=false;this.schedule();}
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
        const count=state.messageCounter||0;
        if(!count||count%6!==0||this.periodic.get(key)===count)return;
        const recent=this.publicMessages(state.chat_history).slice(-6);
        if(!recent.length)return;
        this.periodic.set(key,count);
        const snapshot=controller.createKnowledgeSnapshot(recent.map(m=>m.id));
        const transcript=recent.map(m=>(ReactiveStore.getCharacter(m.character_id)?.name||'Character')+': '+m.content).join('\n');
        if(f.knowledge) await controller.checkAutoStaticKnowledge(transcript);
        if(this.current(key,'journal')&&f.journal)await controller.checkAutoJournal(transcript);
        if(!this.current(key))return;
        if(['static_entries','narrative_timeline','relationship_matrix','journal_entries'].some(k=>JSON.stringify(state[k]||[])!==JSON.stringify(snapshot.snapshot[k]||[]))){
            state.knowledge_revisions=state.knowledge_revisions||[];state.knowledge_revisions.push(snapshot);ReactiveStore.forceSave();
        }
    }
};
