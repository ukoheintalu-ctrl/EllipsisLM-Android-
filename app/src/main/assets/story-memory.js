/* EllipsisLM 1.7: local per-narrative memory and action-first prompt construction.
 * Chat history remains authoritative. Disk memory is a rebuildable extractive index,
 * never an invented summary, and never shared across stories or branches. */
const StoryMemory = {
    cache: new Map(), writes: new Map(), owners: new Map(), stories: new Map(), warned: false,
    key(s,n){return JSON.stringify([String(s),String(n)]);},
    remember(k,record){this.cache.delete(k);this.cache.set(k,record);while(this.cache.size>16)this.cache.delete(this.cache.keys().next().value);},
    indexStory(story){if(!story?.id)return;const id=String(story.id);this.stories.set(id,{id,name:String(story.name||'Story'),player:this.activePlayer(story)});for(const n of story.narratives||[])if(n?.id)this.owners.set(String(n.id),id);},
    async initStories(stories){const list=(stories||[]).filter(s=>s?.id);for(const s of list)this.indexStory(s);for(let i=0;i<list.length;i+=100){try{await this.native('storyMemoryInit',{stories:list.slice(i,i+100).map(s=>({id:String(s.id),name:this.clip(s.name||'Story',180)}))});}catch(e){this.warn(e);}}},
    clean(v){return String(v??'').replace(/<think>[\s\S]*?<\/think>/gi,'').trim();},
    clip(v,n){const t=this.clean(v);if(n<=0)return '';if(t.length<=n)return t;return t.slice(0,Math.max(0,n-1))+'…';},
    excerpt(v,n,query=''){
        const t=this.clean(v);if(t.length<=n)return t;if(n<100)return this.clip(t,n);
        const sentences=t.match(/[^.!?\n]+(?:[.!?]+["”’)]*|$)/gu)||[t];
        const q=this.words(query), scored=sentences.map((s,i)=>({s:s.trim(),i,score:[...this.words(s)].filter(w=>q.has(w)).length*2+(/\b(?:reveals?|detects?|found|discovers?|responds?|opens?|closes?|changes?|registers?|confirms?|notices?|records?|learns?|arrives?|leaves?|fails?|succeeds?|receives?|identifies?)\b/i.test(s)?3:0)}));
        const first=this.clip(scored[0]?.s||t,Math.floor(n*.25)), last=this.clip(scored.at(-1)?.s||'',Math.floor(n*.32));
        const middle=scored.slice(1,-1).sort((a,b)=>b.score-a.score||b.i-a.i)[0]?.s||'';
        return this.clip([first,this.clip(middle,Math.max(0,n-first.length-last.length-8)),last].filter((s,i,a)=>s&&a.indexOf(s)===i).join(' … '),n);
    },
    words(t){return new Set((this.clean(t).toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)||[]).filter(w=>!['that','this','with','from','your','their','they','have','been','were','what','when','then','into','there','would','could','should','which','about','before','after'].includes(w)));},
    hash(t){let h=2166136261;for(let i=0;i<t.length;i++){h^=t.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(16);},
    messages(history,actor=null){
        // No hidden examples, private DMs or other characters' exclusive knowledge.
        return (history||[]).filter(m=>m&&!m.isHidden&&m.type==='chat'&&this.clean(m.content)&&(!m.exclusive_to_char_id||m.exclusive_to_char_id===actor));
    },
    identity(m){return this.hash(JSON.stringify([m.id||m.timestamp||'',m.character_id||'',this.clean(m.content)]));},
    fingerprint(messages){return this.hash(messages.map(m=>this.identity(m)).join('|'));},
    isPlayer(m,player){return !!m&&(m.character_id==='user'||m.character_id===player?.id||m.is_user===true||(!m.character_id&&m.sender_name===player?.name));},
    snapshot(id,history,player,extras={},previous=null){
        const messages=this.messages(history), keys=messages.map(m=>this.identity(m));
        // Build only the retained index entries, reusing unchanged extracts. The complete
        // transcript remains authoritative; edits invalidate the affected entry and its successor.
        const old=previous?.playerId===(player?.id||null)?new Map(previous.entries.map(e=>[e.index,e])):new Map();
        const indexes=messages.length>480?[...Array(60).keys(),...Array.from({length:420},(_,i)=>messages.length-420+i)]:[...messages.keys()];
        const entries=indexes.map(i=>{
            const m=messages[i],key=keys[i],priorKey=keys[i-1]||'',cached=old.get(i);
            if(cached?.key===key&&cached.priorKey===priorKey)return cached;
            const isPlayer=this.isPlayer(m,player);
            return {key,priorKey,index:i,player:isPlayer,speaker:this.clip(m.sender_name||m.character_id||'Narrator',80),note:isPlayer?this.clip(m.content,600):this.excerpt(m.content,560,this.clean(messages[i-1]?.content))};
        });
        return {schema:1,storyId:String(extras.storyId||extras.id||''),narrativeId:id,playerId:player?.id||null,fingerprint:this.hash(keys.join('|')),messageCount:messages.length,updatedAt:new Date().toISOString(),entries,
            timeline:(extras.narrative_timeline||[]).slice(-20).map(x=>this.clip(x,240)),
            relationships:(extras.relationship_matrix||[]).slice(-12).map(x=>this.clip(x,240)),
            location:extras.worldMap?.currentLocation||null};
    },
    activePlayer(state){return (state?.characters||[]).find(c=>c.is_user);},
    async native(action,payload){
        if(!window.EllipsisNative)throw Error('Local Android memory service unavailable');
        let timer;try{return await Promise.race([AndroidFree.call(action,payload),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Local memory operation timed out')),action==='storyMemoryInit'?15000:5000);})]);}finally{clearTimeout(timer);}
    },
    warn(error){
        console.warn('Story memory:',error?.message||error);
        if(this.warned)return;this.warned=true;
        try{UIManager.showNotification('Story memory file unavailable; using saved chat history. Check free device storage.');}catch{}
    },
    persist(narrative){
        if(!narrative?.id||!Array.isArray(narrative?.state?.chat_history))return Promise.resolve();
        const id=String(narrative.id), state=narrative.state;
        const active=StateManager.getState(), isActive=String(active?.narrativeId)===id;
        const storyId=String(narrative.story_id||(isActive?(active.id||active.storyId):'')||this.owners.get(id)||'');
        if(!storyId)return Promise.resolve(); // a new unsaved parent will be indexed on its first open
        this.owners.set(id,storyId);
        const player=isActive?this.activePlayer(active):this.stories.get(storyId)?.player;
        const key=this.key(storyId,id);
        const record=this.snapshot(id,state.chat_history,player,{...state,storyId},this.cache.get(key));
        this.remember(key,record);
        const previous=this.writes.get(key)||Promise.resolve();
        const job=previous.catch(()=>{}).then(()=>this.native('storyMemoryWrite',{storyId,narrativeId:id,data:JSON.stringify(record)})).catch(e=>this.warn(e));
        this.writes.set(key,job);
        job.finally(()=>{if(this.writes.get(key)===job)this.writes.delete(key);});
        return job;
    },
    async load(meta){
        if(!meta?.id||!meta.storyId)return;
        try{
            const key=this.key(meta.storyId,meta.id);
            if(this.cache.has(key))return; // record() validates against canonical history before use
            await (this.writes.get(key)||Promise.resolve());
            if(this.cache.has(key))return;
            const raw=await this.native('storyMemoryRead',{storyId:meta.storyId,narrativeId:meta.id});
            if(raw){const record=JSON.parse(raw);if(record.schema===1&&record.storyId===meta.storyId&&record.narrativeId===meta.id&&Array.isArray(record.entries))this.remember(key,record);}
            else if(meta.history){const record=this.snapshot(meta.id,meta.history,meta.player,{...meta.state,storyId:meta.storyId});this.remember(key,record);await this.native('storyMemoryWrite',{storyId:meta.storyId,narrativeId:meta.id,data:JSON.stringify(record)});}
        }catch(e){this.warn(e);}
    },
    record(meta){
        const saved=this.cache.get(this.key(meta.storyId,meta.id)), publicHistory=this.messages(meta.history);
        // Rebuild if edited, deleted, regenerated, imported, or branched. Never use
        // future turns or untrusted stale state from another story.
        if(saved?.playerId===(meta.player?.id||null)){
            if(saved.fingerprint===this.fingerprint(publicHistory)&&saved.messageCount===publicHistory.length)return saved;
            if(saved.messageCount===publicHistory.length-1&&this.isPlayer(publicHistory.at(-1),meta.player)&&saved.fingerprint===this.fingerprint(publicHistory.slice(0,-1)))return saved;
        }
        return this.snapshot(meta.id,meta.history,meta.player,{...meta.state,storyId:meta.storyId},saved);
    },
    meta(components,state,history,extra={}){
        return {storyId:String(state.id||state.storyId||''),id:String(state.narrativeId||''),history:history||state.chat_history||[],player:this.activePlayer(state),state,components,extra};
    },
    attach(prompt,meta){
        const result=typeof prompt==='string'?{text:prompt,images:[]}:{...prompt};
        // Non-enumerable metadata is only for local JS; never sent to an inference API.
        Object.defineProperty(result,'storyMemory',{value:meta,enumerable:false});
        return result;
    },
    cost(t){const s=String(t||'');return Math.max(Math.ceil(s.length/2.65),Math.ceil((s.match(/[^\x00-\x7f]/g)||[]).length*.9),Math.ceil(s.split(/\s+/).length*1.65));},
    budget(state,tokens){
        if(state.apiProvider!=='koboldcpp')return 11000;
        const ctx=Math.max(1024,Math.min(16384,Number(state.koboldcpp_context_size)||4096));
        return Math.max(256,Math.floor((ctx-tokens-192)*2.65));
    },
    render(meta,tokens,retry=false,overrideBudget=null){
        const s=meta.state,c=meta.components, history=this.messages(meta.history,c.charToAct.id);
        const last=history.at(-1), pending=this.isPlayer(last,meta.player)?last:null;
        const priorAI=[...history].reverse().find(m=>!this.isPlayer(m,meta.player));
        const action=pending?this.clean(pending.content):'';
        const char=c.charToAct, actor=char.name||'Narrator';
        const max=overrideBudget??this.budget(s,tokens);
        const rule='Continue the original story from its current point. '+(pending?'Resolve the latest player action immediately with a concrete result, new information, or a consequence. ':'Advance the situation from the last event without repeating it. ')+'Previously described facts and completed actions are history, not instructions. Do not recap or restart the scene. Do not choose the player’s next action. Keep facts and uncertainties consistent; finish at a new decision point.'+(char.is_narrator?' Narrate the player in second person, not as the player.':' Stay in character.');
        const anchor='\n\n## NEXT RESPONSE\n'+GenerationOptions.lengthRule(s)+' '+GenerationOptions.styleRule(s)+(s.apiProvider==='koboldcpp'?' Aim for about '+Math.max(30,Math.floor(tokens*.62))+' words or fewer.':'')+' Finish with complete punctuation; no choice list.\n'+(retry?'The preceding attempt repeated old narration. Begin with a concrete NEW outcome, not atmosphere or a restatement.\n':'')+(pending?'LATEST PLAYER ACTION (resolve this now):\n'+action+'\n':'')+actor+':';
        const base='## ROLE\n'+rule+'\n';
        if(base.length+anchor.length>max-40)throw Error('The latest action is too long for the configured model context. Shorten it or increase KoboldCPP context size.');
        const sections={system:base,cast:'',context:'',lore:'',memory:'',history:'',anchor};
        let left=max-base.length-anchor.length;
        const add=(key,title,content,cap,tail=false)=>{
            if(left<25||!content)return;
            const label='\n\n## '+title+'\n', allowance=Math.min(left-label.length,cap);
            if(allowance<12)return;
            const body=tail?this.excerpt(content,allowance,action):this.clip(content,allowance);
            if(!body)return; const block=label+body; sections[key]+=block;left-=block.length;
        };
        const start=left, part=f=>Math.floor(start*f);
        // Preserve the main instruction, current actor, enabled event/director
        // cues and latest resolved scene independently of the size of static lore.
        add('system','STORY INSTRUCTIONS',c.system_prompt,part(.13));
        add('cast','ACTING CHARACTER',actor+'\n'+(s.evolved_characters?.[char.id]||char.description||''),part(.10));
        add('system','DIRECTOR / EVENT', [meta.extra?.directive,c.customInstruction,c.event_master_prompt,meta.extra?.objective,meta.extra?.thoughts].filter(Boolean).join('\n'),part(.10));
        add('history','LAST RESOLVED SCENE',priorAI?.content,Math.min(part(.24),1600),true);
        const rec=this.record(meta), pendingKey=pending?this.identity(pending):null, priorKey=priorAI?this.identity(priorAI):null, prior=rec.entries.filter(e=>e.key!==pendingKey&&e.key!==priorKey);
        const q=this.words(action+' '+this.clip(priorAI?.content,800));
        const recent=prior.slice(-10);
        // The native index retains a compact working set. Older uncached messages
        // remain available in the canonical transcript and can still be retrieved.
        const seen=new Set(prior.map(e=>e.key));
        const archived=rec.messageCount>rec.entries.length?this.messages(meta.history).map((m,index)=>({m,index,key:this.identity(m)})).filter(e=>!seen.has(e.key)&&e.m!==pending&&e.m!==priorAI&&e.index<Math.max(0,history.length-12)).map(e=>({...e,score:[...this.words(this.clip(e.m.content,1600))].filter(w=>q.has(w)).length})).filter(e=>e.score>1).sort((a,b)=>b.score-a.score).slice(0,6).map(e=>({key:e.key,index:e.index,player:this.isPlayer(e.m,meta.player),note:this.excerpt(e.m.content,240,action)})):[];
        const distant=[...prior.slice(0,-10),...archived].map(e=>({e,score:[...this.words(e.note)].filter(w=>q.has(w)).length})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.e.index-a.e.index).slice(0,6).map(x=>x.e);
        const selected=[...new Map([...distant,...recent].map(e=>[e.key,e])).values()].sort((a,b)=>a.index-b.index);
        // A pending action is never recorded as a completed one. Older outcomes
        // are extractive notes (not fabricated facts or instructions).
        const lines=selected.map(e=> (e.player?'Earlier player action: ':'Earlier recorded outcome: ')+this.clip(e.note,e.player?200:250));
        const memoBudget=part(.25), chosen=new Map();let size=0;
        const pick=(e,limit)=>{const i=selected.indexOf(e);if(i<0||chosen.has(i))return;const line=lines[i];if(size+line.length+1>limit)return;chosen.set(i,line);size+=line.length+1;};
        // Give older relevant events a reserved share, then fill the balance with recent turns.
        for(const e of distant)pick(e,Math.floor(memoBudget*.35));
        for(const e of [...recent].reverse())pick(e,memoBudget);
        for(const e of [...selected].reverse())pick(e,memoBudget);
        add('memory','STORY MEMORY (chronological records)',[...chosen].sort((a,b)=>a[0]-b[0]).map(x=>x[1]).join('\n'),memoBudget);
        const timeline=(s.narrative_timeline||[]).slice(-8).join('\n'), rel=(s.relationship_matrix||[]).slice(-6).join('\n');
        const journal=typeof MobileAgents!=='undefined'?MobileAgents.journalContext(s):'';
        add('context','SCENE / STATS / JOURNAL', [c.location_context,c.stats_context,journal,timeline,rel].filter(Boolean).join('\n'),part(.15));
        const triggered=(s.dynamic_entries||[]).filter(e=>e&&String(e.triggers||'').split(',').some(t=>t.trim()&&(action+' '+this.clip(priorAI?.content,800)).toLowerCase().includes(t.trim().toLowerCase()))).map(e=>({title:e.title,content:e.content_fields?.[e.current_index||0]||e.content}));
        const dynamic=(meta.history||[]).filter(m=>m?.type==='lore_reveal'&&!m.isHidden&&(!m.exclusive_to_char_id||m.exclusive_to_char_id===char.id)).slice(-8).map(m=>({title:'Revealed lore',content:m.content}));
        const lore=[...(s.static_entries||[]),...triggered,...dynamic].filter(e=>e?.content).map((e,i)=>({e,i,score:[...this.words(e.title+' '+this.clip(e.content,1800))].filter(w=>q.has(w)).length+(dynamic.includes(e)||triggered.includes(e)?6:0)})).sort((a,b)=>b.score-a.score||a.i-b.i);
        // Lore consumes only the remaining space; never the pending player action.
        for(const {e} of lore){if(left<Math.max(120,part(.11)))break;add('lore','WORLD LORE',e.title+': '+e.content,Math.min(left-25-part(.08),Math.max(220,Math.floor(start*.11))));}
        add('cast','PRESENT CHARACTERS',c.characters,Math.min(left-30,part(.10)));
        const examples=typeof MobileAgents!=='undefined'?MobileAgents.examples(s,c):'';
        add('system','EXAMPLE STYLE',examples,Math.min(left-30,part(.05)));
        const text=sections.system+sections.cast+sections.context+sections.lore+sections.memory+sections.history+sections.anchor;
        // A chars budget is an estimate; actual token count is optionally checked
        // against the local tokenizer immediately before a real generation.
        return {text,sections,pruned:Math.max(0,history.length-selected.length-2)};
    },
    grams(t){const w=this.clean(t).toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];let set=new Set();for(let i=0;i+4<w.length;i++)set.add(w.slice(i,i+5).join(' '));return set;},
    repeated(text,meta){
        const candidate=this.grams(text);if(candidate.size<20)return false;
        const prior=this.messages(meta.history,meta.components.charToAct.id).filter(m=>!this.isPlayer(m,meta.player)).slice(-4);
        const old=new Set(prior.flatMap(m=>[...this.grams(m.content)]));
        const overlap=[...candidate].filter(x=>old.has(x)).length/candidate.size;
        return overlap>=.37;
    },
    install(){
        const getStories=DBService.getAllStories;
        DBService.getAllStories=async function(){const list=await getStories.call(this);const unregistered=(list||[]).filter(s=>!StoryMemory.stories.has(String(s.id)));for(const s of list||[])StoryMemory.indexStory(s);StoryMemory.initStories(unregistered).catch(e=>StoryMemory.warn(e));return list;};
        const saveStory=DBService.saveStory;
        DBService.saveStory=async function(story){const ok=await saveStory.call(this,story);if(ok&&story?.id){const known=StoryMemory.stories.has(String(story.id));StoryMemory.indexStory(story);if(!known)await StoryMemory.initStories([story]);}return ok;};
        const deleteStory=DBService.deleteStory;
        DBService.deleteStory=async function(id){const ok=await deleteStory.call(this,id);if(ok){const storyId=String(id);await Promise.all([...StoryMemory.writes.values()]);for(const [k,v] of StoryMemory.cache)if(v.storyId===storyId)StoryMemory.cache.delete(k);for(const [n,owner] of StoryMemory.owners)if(owner===storyId)StoryMemory.owners.delete(n);StoryMemory.stories.delete(storyId);try{await StoryMemory.native('storyMemoryDeleteStory',{storyId});}catch(e){StoryMemory.warn(e);}}return ok;};
        const db=DBService.saveNarrative;
        DBService.saveNarrative=async function(n){const ok=await db.call(this,n);if(ok)await StoryMemory.persist(n);return ok;};
        const remove=DBService.deleteNarrative;
        DBService.deleteNarrative=async function(id){const ok=await remove.call(this,id);if(ok){const storyId=StoryMemory.owners.get(String(id));const key=StoryMemory.key(storyId,id);StoryMemory.cache.delete(key);try{await (StoryMemory.writes.get(key)||Promise.resolve());await StoryMemory.native('storyMemoryDelete',{storyId:storyId||'',narrativeId:String(id)});StoryMemory.owners.delete(String(id));}catch(e){StoryMemory.warn(e);}}return ok;};
        const guide=ReaderFlow.guidance;
        ReaderFlow.guidance=function(prompt,state,tokens){
            if(!prompt?.storyMemory)return guide.call(this,prompt,state,tokens);
            const meta=prompt.storyMemory;
            const rendered=StoryMemory.render(meta,tokens,meta.retry,meta.budget);
            return {...prompt,text:rendered.text};
        };
        const turn=ReaderFlow.completeTurn;
        ReaderFlow.completeTurn=async function(prompt,state,signal,options={}){
            const meta=prompt?.storyMemory;
            if(!meta)return turn.call(this,prompt,state,signal,options);
            meta.retry=false;meta.budget=null;
            await StoryMemory.load(meta);
            if(signal?.aborted)throw new DOMException('Aborted','AbortError');
            const tokens=state.apiProvider==='koboldcpp'?this.storyBudget(state,options.storyOpening):768;
            if(state.apiProvider==='koboldcpp'){
                // When supported by KoboldCPP, count with its actual tokenizer;
                // otherwise use the conservative budget and reserved reply room.
                const ctrl=new AbortController(), timer=setTimeout(()=>ctrl.abort(),2200);
                const abort=()=>ctrl.abort();signal?.addEventListener('abort',abort,{once:true});
                try{
                    const ctx=Math.max(1024,Math.min(16384,Number(state.koboldcpp_context_size)||4096));
                    const input=StoryMemory.render(meta,tokens);
                    const endpoint=String(state.koboldcpp_url||'http://127.0.0.1:5001').match(/^https?:\/\/[^/]+/i)?.[0]||'http://127.0.0.1:5001';
                    const res=await fetch(endpoint+'/api/extra/tokencount',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:input.text}),signal:ctrl.signal});
                    if(res.ok){const data=await res.json(),count=Number(data.value??data.count);if(count>0&&count+tokens+192>ctx)meta.budget=Math.max(256,Math.floor(input.text.length*(ctx-tokens-192)/count*.9));}
                }catch(e){if(signal?.aborted)throw e;}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
            }
            if(signal?.aborted)throw new DOMException('Aborted','AbortError');
            let result=await turn.call(this,prompt,state,signal,options);
            if(StoryMemory.repeated(result?.text,meta)){
                meta.retry=true;
                result=await turn.call(this,prompt,state,signal,{...options,onToken:null});
                if(StoryMemory.repeated(result?.text,meta))throw Error('The model repeated the previous scene twice. Your action is still saved; retry with a shorter reply or another model.');
            }
            return result;
        };
        // Loading a narrative can restore memory immediately without waiting for
        // the next generation; DB remains the source of truth if the file is absent.
        const clear=DBService.clearStore;
        DBService.clearStore=async function(store){const ok=await clear.call(this,store);if(ok&&store==='narratives'){await Promise.all([...StoryMemory.writes.values()]);StoryMemory.cache.clear();StoryMemory.owners.clear();StoryMemory.stories.clear();try{await StoryMemory.native('storyMemoryClear',{});}catch(e){StoryMemory.warn(e);}}return ok;};
        const choices=ReaderFlow.choicePrompt;
        ReaderFlow.choicePrompt=function(state,last){
            const original=choices.call(this,state,last), player=StoryMemory.activePlayer(state);
            const recent=StoryMemory.messages(state.chat_history).filter(m=>StoryMemory.isPlayer(m,player)).slice(-4).map(m=>StoryMemory.clip(m.content,220));
            const max=state.apiProvider==='koboldcpp'?Math.max(350,Math.min(3500,StoryMemory.budget(state,192)-720)):3500;
            const instruction='\nOffer four distinct next actions. Do not repeat already selected actions: '+StoryMemory.clip(recent.join(' | '),Math.floor(max*.16))+'\nFour choices:';
            const latest='\nLatest scene (use this):\n'+StoryMemory.clip(last?.content||'',Math.floor(max*.40));
            const head=StoryMemory.clip(original,Math.max(100,max-latest.length-instruction.length));
            return head+latest+instruction;
        };
    },
    exportActive(){
        const s=StateManager.getState();
        if(!s?.narrativeId){UIManager.showNotification('Open a story first.');return;}
        const record=this.snapshot(String(s.narrativeId),s.chat_history,this.activePlayer(s),{...s,storyId:s.id||s.storyId});
        const a=document.createElement('a');a.download='story_memory.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }
};
