/* EllipsisLM 1.9: local per-narrative memory and action-first prompt construction.
 * Chat history remains authoritative. Disk memory is a rebuildable extractive index,
 * never an invented summary, and never shared across stories or branches. */
const StoryMemory = {
    cache: new Map(), writes: new Map(), owners: new Map(), stories: new Map(), warned: false, archiveCache:new Map(), persistedFingerprint:new Map(), identityCache:new WeakMap(), historyPage:null, pageSize:80,
    key(s,n){return JSON.stringify([String(s),String(n)]);},
    remember(k,record){this.cache.delete(k);this.cache.set(k,record);while(this.cache.size>16)this.cache.delete(this.cache.keys().next().value);},
    indexStory(story){if(!story?.id)return;const id=String(story.id);this.stories.set(id,{id,name:String(story.name||'Story'),player:this.activePlayer(story)});for(const n of story.narratives||[])if(n?.id)this.owners.set(String(n.id),id);},
    async initStories(stories){const list=(stories||[]).filter(s=>s?.id);for(const s of list)this.indexStory(s);for(let i=0;i<list.length;i+=100){try{await this.native('storyMemoryInit',{stories:list.slice(i,i+100).map(s=>({id:String(s.id),name:this.clip(s.name||'Story',180)}))});}catch(e){this.warn(e);}}},
    clean(v){return String(v??'').replace(/<think>[\s\S]*?<\/think>/gi,'').trim();},
    clip(v,n){const t=this.clean(v);if(n<=0)return '';if(t.length<=n)return t;return t.slice(0,Math.max(0,n-1))+'…';},
    sceneTail(v,n){
        const t=this.clean(v);if(n<=0)return '';if(t.length<=n)return t;
        const tail=t.slice(-Math.max(1,n-2));
        const boundary=tail.search(/[.!?][”’"')]*\s+/u);
        if(boundary>=0&&boundary<Math.min(160,tail.length*.3)){const match=tail.slice(boundary).match(/^[.!?][”’"')]*\s+/u);if(match)return '… '+tail.slice(boundary+match[0].length).trimStart();}
        const space=tail.indexOf(' ');return '… '+(space>=0&&space<45?tail.slice(space+1):tail);
    },
    excerpt(v,n,query=''){
        const t=this.clean(v);if(t.length<=n)return t;if(n<100)return this.sceneTail(t,n);
        const sentences=t.match(/[^.!?\n]+(?:[.!?]+["”’)]*|$)/gu)||[t];
        const q=this.words(query), scored=sentences.map((sentence,i)=>({s:sentence.trim(),i,score:[...this.words(sentence)].filter(w=>q.has(w)).length*3+(/\b(?:reveals?|detects?|found|discovers?|responds?|opens?|closes?|changes?|registers?|confirms?|notices?|records?|learns?|arrives?|leaves?|fails?|succeeds?|receives?|identifies?)\b/i.test(sentence)?3:0)}));
        const last=this.sceneTail(t,Math.floor(n*.45)),budget=Math.max(0,n-last.length-5);
        const ranked=scored.filter(x=>x.i<scored.length-1&&x.score>0).sort((a,b)=>b.score-a.score||b.i-a.i);
        const chosen=[];let remaining=budget;
        for(const entry of ranked){if(remaining<20||chosen.length>=3)break;const fragment=this.clip(entry.s,remaining);chosen.push({i:entry.i,s:fragment});remaining-=fragment.length+3;}
        const middle=chosen.sort((a,b)=>a.i-b.i).map(x=>x.s).join(' … ');
        return this.clip([middle,last].filter((x,i,arr)=>x&&arr.indexOf(x)===i).join(' … '),n);
    },
    stopWords:new Set(['that','this','with','from','your','their','they','have','been','were','what','when','then','into','there','would','could','should','which','about','before','after']),
    words(t){
        const terms=new Set(this.clean(t).toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)||[]);
        for(const word of this.stopWords)terms.delete(word);return terms;
    },
    hash(t){let h=2166136261;for(let i=0;i<t.length;i++){h^=t.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(16);},
    messages(history,actor=null){
        // No hidden examples, private DMs or other characters' exclusive knowledge.
        return (history||[]).filter(m=>m&&!m.isHidden&&m.type==='chat'&&this.clean(m.content)&&(!m.exclusive_to_char_id||m.exclusive_to_char_id===actor));
    },
    identity(m){const content=String(m.content??''),id=m.id||m.timestamp||'',char=m.character_id||'',old=this.identityCache.get(m);
        if(old&&old.content===content&&old.id===id&&old.char===char)return old.key;
        const key=this.hash(JSON.stringify([id,char,this.clean(content)]));this.identityCache.set(m,{content,id,char,key});return key;},
    fingerprint(messages){return this.hash(messages.map(m=>this.identity(m)).join('|'));},
    isPlayer(m,player){return !!m&&(m.character_id==='user'||m.character_id===player?.id||m.is_user===true||(!m.character_id&&m.sender_name===player?.name));},
    snapshot(id,history,player,extras={},previous=null){
        const messages=this.messages(history), keys=messages.map(m=>this.identity(m));
        // Build only the retained index entries, reusing unchanged extracts. The complete
        // transcript remains authoritative; edits invalidate the affected entry and its successor.
        const old=previous?.revision===2&&previous.playerId===(player?.id||null)?new Map(previous.entries.map(e=>[e.index,e])):new Map();
        const indexes=messages.length>480?[...Array(60).keys(),...Array.from({length:420},(_,i)=>messages.length-420+i)]:[...messages.keys()];
        const entries=indexes.map(i=>{
            const m=messages[i],key=keys[i],priorKey=keys[i-1]||'',cached=old.get(i);
            if(cached?.key===key&&cached.priorKey===priorKey)return cached;
            const isPlayer=this.isPlayer(m,player);
            return {key,priorKey,index:i,player:isPlayer,speaker:this.clip(m.sender_name||m.character_id||'Narrator',80),note:isPlayer?this.clip(m.content,600):this.excerpt(m.content,560,this.clean(messages[i-1]?.content))};
        });
        return {schema:1,revision:2,storyId:String(extras.storyId||extras.id||''),narrativeId:id,playerId:player?.id||null,fingerprint:this.hash(keys.join('|')),messageCount:messages.length,updatedAt:new Date().toISOString(),entries,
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
        const cached=this.cache.get(key);
        if(cached&&cached.fingerprint===record.fingerprint&&cached.playerId===record.playerId&&
            JSON.stringify(cached.timeline)===JSON.stringify(record.timeline)&&
            JSON.stringify(cached.relationships)===JSON.stringify(record.relationships)&&
            JSON.stringify(cached.location)===JSON.stringify(record.location)&&this.persistedFingerprint?.get(key)===record.fingerprint){
            return this.writes.get(key)||Promise.resolve();
        }
        this.persistedFingerprint.delete(key);
        this.remember(key,record);
        const previous=this.writes.get(key)||Promise.resolve();
        const job=previous.catch(()=>{}).then(()=>this.native('storyMemoryWrite',{storyId,narrativeId:id,data:JSON.stringify(record)})).then(()=>{
            if(this.cache.get(key)===record){this.persistedFingerprint.set(key,record.fingerprint);while(this.persistedFingerprint.size>16)this.persistedFingerprint.delete(this.persistedFingerprint.keys().next().value);}
        }).catch(e=>{this.persistedFingerprint.delete(key);this.warn(e);});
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
        if(saved?.revision===2&&saved.playerId===(meta.player?.id||null)){
            if(saved.fingerprint===this.fingerprint(publicHistory)&&saved.messageCount===publicHistory.length)return saved;
            if(saved.messageCount===publicHistory.length-1&&this.isPlayer(publicHistory.at(-1),meta.player)&&saved.fingerprint===this.fingerprint(publicHistory.slice(0,-1)))return saved;
        }
        return this.snapshot(meta.id,meta.history,meta.player,{...meta.state,storyId:meta.storyId},saved);
    },
    archiveIndex(meta){
        if(meta.archive)return meta.archive;
        const history=this.messages(meta.history),keys=history.map(m=>this.identity(m));
        const key=this.key(meta.storyId,meta.id),old=this.archiveCache.get(key);
        const append=!!old&&keys.length>=old.keys.length&&old.keys.every((k,i)=>keys[i]===k);
        const entries=append?old.entries.slice():[],postings=append?old.postings:new Map();
        const from=append?old.entries.length:0;
        for(let i=from;i<history.length;i++){
            const msg=history[i],cached=old?.keys[i]===keys[i]?old.entries[i]:null;
            // Keep a compact lexical index; raw text remains in the saved chat, not duplicated.
            const words=cached?.terms||[...this.words(msg.content)];
            const terms=words.length>180?[...words.slice(0,90),...words.slice(-90)]:words;
            entries.push({key:keys[i],terms});
            for(const word of terms){let list=postings.get(word);if(!list)postings.set(word,list=[]);list.push(i);}
        }
        // Copy-on-edit/truncate; append reuses the active index, not the transcript.
        const index={keys,entries,postings,history};meta.archive=index;
        this.archiveCache.delete(key);this.archiveCache.set(key,{keys,entries,postings});
        while(this.archiveCache.size>2)this.archiveCache.delete(this.archiveCache.keys().next().value);
        return index;
    },
    searchArchive(meta,query,excluded){
        const index=this.archiveIndex(meta),scores=new Map(),length=index.history.length,cutoff=length-12;
        for(const word of query){
            const postings=index.postings.get(word);if(!postings?.length)continue;
            const weight=Math.log(1+length/postings.length);
            for(const i of postings){
                if(i>=cutoff||excluded.has(index.keys[i]))continue;
                scores.set(i,(scores.get(i)||0)+1+weight);
            }
        }
        // Only eight passages are ever consumed. Keep a bounded, ordered
        // result list instead of sorting every hit in a million-word archive.
        const top=[];
        for(const [i,score] of scores){
            if(top.length===8){const last=top[7];if(score<last[1]||score===last[1]&&i<last[0])continue;}
            let n=0;while(n<top.length&&(top[n][1]>score||top[n][1]===score&&top[n][0]>i))n++;
            top.splice(n,0,[i,score]);if(top.length>8)top.pop();
        }
        const terms=[...query].join(' ');
        return top.map(([i,score])=>({key:index.keys[i],index:i,player:this.isPlayer(index.history[i],meta.player),note:this.excerpt(index.history[i].content,300,terms),score}));
    },
    page(state){
        const total=(state?.chat_history||[]).length,key=this.key(state?.id||'',state?.narrativeId||'');
        const latest=Math.max(0,total-this.pageSize);
        let cursor=this.historyPage;
        if(!cursor||cursor.key!==key||cursor.total!==total){cursor={key,total,start:latest,end:total};this.historyPage=cursor;}
        return {start:cursor.start,end:cursor.end,total,latest:cursor.end===total};
    },
    movePage(direction){
        const state=StateManager.getState(),page=this.page(state);if(!state)return;
        let start,end;
        if(direction===0){start=Math.max(0,page.total-this.pageSize);end=page.total;}
        else if(direction<0){end=page.start;start=Math.max(0,end-this.pageSize);if(!end)return;}
        else {start=page.end;end=Math.min(page.total,start+this.pageSize);if(start>=end)return;}
        this.historyPage={key:this.key(state.id||'',state.narrativeId||''),total:page.total,start,end};UIManager.renderChat();
    },
    pageControl(page,where){
        const button=(label,dir)=>'<button type="button" class="rounded-md px-3 py-2 text-sm bg-gray-700 hover:bg-gray-600 text-white" onclick="StoryMemory.movePage('+dir+')">'+label+'</button>';
        if(where==='top'&&page.start>0)return '<div class="flex flex-wrap justify-center gap-2 my-3">'+button('Read earlier messages ('+page.start.toLocaleString('en-US')+' older)',-1)+'</div>';
        if(where==='bottom'&&!page.latest)return '<div class="flex flex-wrap justify-center gap-2 my-3">'+button('Read newer messages',1)+button('Back to latest',0)+'</div>';
        return '';
    },
    externalPerspective(value){
        return String(value||'').split(/(".*?"|“[^”]*”|‘[^’]*’)/gu).map((part,i)=>i%2?part:part.replace(/\bI (?:was|am)\b/g,m=>m==='I was'?'you were':'you are').replace(/\bI\b/g,'you').replace(/\bMy\b/g,'Your').replace(/\bmy\b/g,'your').replace(/\bmyself\b/g,'yourself').replace(/\bmine\b/g,'yours').replace(/\bme\b/g,'you')).join('');
    },
    narrator(meta){const actor=meta.components.charToAct;return !!actor.is_narrator||(/^narrator$/i.test(actor.name||'')&&!actor.is_user);},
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
        const ctx=(typeof MobileAgents!=='undefined'&&typeof MobileAgents.contextLimit==='function'?MobileAgents.contextLimit(state):Math.max(1024,Math.min(32768,Number(state.koboldcpp_context_size)||4096)));
        return Math.max(256,Math.floor((ctx-tokens-192)*2.65));
    },
    // Classify explicit decisions, not the subject of the preceding scene.
    // Retreat is a direction, not a generic move or instruction to scan again.
    retreatRequested(value){
        const t=this.clean(value).toLowerCase();
        return /\b(?:run(?:ning)?\s+(?:away|from|off)|get\s+(?:away|out)|escape\b|flee\b|retreat\b|withdraw\b|disengage\b|back\s+(?:away|off|out)|pull\s+(?:away|back|out)|turn\s+(?:away|around)|sail\s+away|move\s+away|leave\s+(?:the\s+)?(?:area|room|scene|location|vicinity|anomaly|hazard|danger|site|building|ship|station|zone|place)|depart\b|evacuate\b|make\s+(?:a\s+)?(?:run|break)\s+for)\b/i.test(t)
            && !/\b(?:do not|don't|never|avoid|must not|cannot|can't|refuse to)\s+(?:run\b|escape\b|flee\b|retreat\b|withdraw\b|disengage\b|leave\b|depart\b|evacuate\b|back\s+away|move\s+away)/i.test(t);
    },
    compactRepetition(value){
        const t=this.clean(value);if(t.length<800)return t;
        const sentences=t.match(/[^.!?\n]+(?:[.!?]+["”’)]*|$)/gu)||[t],seen=new Set(),out=[];
        for(const sentence of sentences){const a=sentence.trim(),key=a.toLowerCase();if(a.length>45&&seen.has(key))continue;seen.add(key);out.push(a);}
        return out.join(' ');
    },
    resolvedScene(value,max){
        // Generated CYOA-like questions are suggestions, not established events.
        // Remove a trailing narrator question, without removing NPC dialogue.
        const scene=this.compactRepetition(value).replace(/(?:^|\n\s*\n)(?:Do you|Will you|Would you|What do you|Which (?:action|option)|What will you)\b[^\n]*\?\s*$/i,'').trim();
        return this.excerpt(scene,max,scene.slice(0,350));
    },
    retreatScene(value,max){
        const scene=this.resolvedScene(value,Math.max(max,900));
        // A superseded invitation is not an event or a constraint on departure.
        const sentences=scene.match(/[^.!?]+[.!?]?/g)||[];
        const retained=sentences.filter(x=>!/\b(?:suggests?|invites?|urges?|encourages?|tempts?|asks? you)\b[^.!?]{0,80}\b(?:scan|investigat|analy[sz]|inspect)/i.test(x));
        return this.sceneTail(retained.join(' ').trim()||scene,max);
    },
    readinessRequested(action){return /\b(?:battle ready|combat ready|prepare (?:for combat|defen[cs]e)|ready (?:the |my |your )?(?:weapons|defen[cs]es)|raise (?:the |my |your )?shields)\b/i.test(action);},
    readinessResolved(prose){
        const lead=String(prose||'').slice(0,1000);
        const subject=/\b(?:weapons?|guns?|shields?|defen[cs]es?|defensive systems?|combat systems?|battle stations?|alert status|readiness|security systems?)\b/i;
        const outcome=/\b(?:ready|readied|armed|arm(?:s|ed)?|online|activated|active|engaged|rais(?:e|ed|es)|charged|lock(?:ed|s)?|deployed|confirmed|green|standby|stationed|targeting|offline|jammed|blocked|unavailable|refus\w*|fail\w*|cannot|unable|not responding|unresponsive)\b/i;
        return subject.test(lead)&&outcome.test(lead)||/\b(?:battle stations confirmed|combat readiness confirmed|combat alert (?:sounds|activates)|all hands at battle stations)\b/i.test(lead);
    },
    actionDirective(action){
        if(!action)return '';
        if(this.retreatRequested(action))return 'The decision is to LEAVE, not investigate. Begin with the physical result of leaving: movement away, changed distance/location, or an attempted retreat stopped by a concrete physical obstacle. If the route is clear, the departure succeeds; do not invent a barrier to prolong the scene. The abandoned investigation is over. Do not have the player initiate another scan, approach the danger, or choose to stay unless explicitly requested in this action. Do not merely describe the danger again.';
        if(this.readinessRequested(action))return 'Show readiness confirmed or a specific obstacle, then resolve the rest of the action. Do not invent another decision.';
        if(/\b(?:shut down|switch off|turn off|power off|deactivate)\b/i.test(action))return 'Show each named device becoming off, silent or dark; if blocked, name the concrete reason. Do not leave it active without explanation.';
        if(/\b(?:open|unlock)\b/i.test(action))return 'Show what opens and what is inside, or identify the exact lock or obstruction and how the attempt changes it. Do not defer the same attempt or introduce another vague mystery.';
        if(/\b(?:ask|request|tell me|speak plainly|question|confirm)\b/i.test(action))return 'Respond to the actual question directly. A named NPC speaks or gives a concrete answer, location, instruction, useful clue, or explicit reason for refusal. Do not replace the answer with atmospheric description or silence.';
        if(/\b(?:scan|analy[sz]e|inspect|investigate|examine|check|observe|watch)\b/i.test(action))return 'Start with something the action actually reveals, a changed reading, a discovery or a specific obstacle. Do not repeat the same examination or its motivation.';
        return '';
    },
    retreatResolved(prose){
        const lead=String(prose||'').trim().slice(0,850);
        // Mere intent or being pulled toward the hazard is not a retreat.
        const travel=/\b(?:you (?:run\s+(?:away|from|toward the exit)|ran\s+(?:away|from|toward the exit)|flee|fled|retreat(?:ed)?|withdraw|withdrew|disengage(?:d)?|escape(?:d)?|depart(?:ed)?|leave\s+(?:the\s+)?(?:area|room|scene|location|vicinity|anomaly|hazard|danger|site|building|ship|station|zone|place)|left\s+(?:the\s+)?(?:area|room|scene|location|vicinity|anomaly|hazard|danger|site|building|ship|station|zone|place)|evacuate(?:d)?|back(?:ed)? away|pull(?:ed)? away|turn(?:ed)? (?:away|around)|move(?:d)? away|sail(?:ed)? away)|(?:ship|vessel|boat|hull|you|vehicle)\b[^.!?\n]{0,80}\b(?:turns? away|turned away|accelerates? away|accelerated away|backs? away|backed away|pulls? away|pulled away|moves? away|moved away|heads? away|headed away|retreats?|retreated|disengages?|disengaged|withdraws?|withdrew|reverses?|reversed)|(?:distance|gap|separation)\b[^.!?\n]{0,60}\b(?:increases?|increased|grows?|grew|widens?|widened|opens?|opened)|(?:recedes?|receded|falls? behind|fell behind|fades? into the distance|faded into the distance|out of range|out of reach|safely away|left behind|farther away|further away))\b/i;
        const attempted=/\b(?:retreat|withdraw|escape|flee|run away|leave|depart|disengage|reverse|turn away|turn around|pull away|back away|head away|course away|away from|engines? (?:reverse|reversed|roar|roared|strain|strained)|throttl\w*|propulsion|rudder|exit|way out)\b/i;
        const barrier=/\b(?:blocked|blocks?|prevent\w*|jam(?:s|med)?|stalls?|stalled|failed?|fails?|refus\w*|locked|seized|immobiliz\w*|trapped|held fast|cannot move|can't move|unable to move|no movement|won't respond|unresponsive|does not respond|do not respond|cannot turn|unable to turn|cannot escape|unable to escape|holds? (?:you|the ship|the vessel) (?:in place|fast)|drag(?:s|ged)? (?:you|the ship|the vessel) back|overpower\w*|against (?:the|your) (?:engines?|thrust))\b/i;
        // A specific impediment to an actual attempt is a valid consequence.
        const physical=/\b(?:you|your (?:ship|vessel|boat|feet|engines?)|the (?:ship|vessel|boat|courier))\b[^.!?\n]{0,85}\b(?:cross(?:ed|es)? (?:the )?(?:threshold|exit|boundary)|(?:head|headed|move|moved|sail|sailed|race|raced|run|ran|step|stepped|drive|drove|accelerat\w*) (?:out|outside|clear|away|down the road)|put(?:s)? (?:\w+ ){0,4}(?:distance|space) between|(?:left|leaves) [^.!?]{0,30} behind)\b/i;
        // Departures often name the destination instead of repeating "away".
        // Require an actual movement verb and a concrete exit/destination in
        // the same sentence; intentions and hypothetical movement do not count.
        const exitMovement=lead.split(/[.!?\n]+/).some(line=>/\b(?:you|your (?:feet|ship|vessel|boat)|the (?:ship|vessel|courier))\b[^.!?]{0,50}\b(?:sprint(?:ed|s)?|dash(?:ed|es)?|bolt(?:ed|s)?|hurry|hurried|walk(?:ed|s)?|run|ran|race(?:d|s)?|rush(?:ed|es)?|step(?:ped|s)?|cross(?:ed|es)?|pass(?:ed|es)?|stream(?:ed|s)?|sail(?:ed|s)?|speed|sped)\b[^.!?]{0,55}\b(?:through the (?:open )?(?:door(?:way)?|exit|gate)|out (?:of|into|onto)|outside|onto the road|down the road|beyond the (?:door|gate|boundary)|into open (?:water|sea)|past the (?:gate|exit|boundary))\b/i.test(line)&&!/\b(?:want|hope|plan|intend|imagine|might|could|would|should|will|about to|not|never|unable|cannot|can't|didn't|try|tried)\b/i.test(line));
        return exitMovement||physical.test(lead)||travel.test(lead)&&(/\b(?:away|retreat\w*|withdraw\w*|withdrew|flee|fled|escape\w*|depart\w*|evacuate\w*|distance|gap|separation|left|leave|revers\w*|disengag\w*|behind|out of range|out of reach)\b/i.test(lead)) || attempted.test(lead)&&barrier.test(lead);
    },
    sceneTurn(meta){
        const raw=meta.history||[], actor=meta.components.charToAct.id;
        const history=this.messages(raw,actor);
        const last=history.at(-1), move=typeof StoryQuality!=='undefined'?StoryQuality.locationReceipt(raw):null;
        let pending=this.isPlayer(last,meta.player)?last:null;
        let priorAI=[...history].reverse().find(m=>!this.isPlayer(m,meta.player));
        // A confirmed move is an action, even though its receipt is not a chat bubble.
        const arrived=move&&(!priorAI||raw.lastIndexOf(priorAI)<move.index);
        if(arrived){
            priorAI=null;
            if(!pending||raw.lastIndexOf(pending)<move.index)pending={content:'Arrive at '+move.name+'.',character_id:meta.player?.id||'user',type:'chat'};
        }
        return {history,pending,priorAI,move,arrived};
    },
    locationProblem(text,meta){
        const {move,arrived}=this.sceneTurn(meta);
        if(!move)return '';
        const prose=this.clean(text).replace(/"[^"]*"|“[^”]*”/gu,' ');
        if(!arrived){
            const {pending}=this.sceneTurn(meta);
            if(this.intent(pending?.content||'').has('move'))return '';
            // Only high-confidence present-location assertions, not memories,
            // dialogue, comparisons, or a distant place being discussed.
            const known=(meta.state.worldMap?.grid||[]).map(l=>l.name).filter(n=>n&&n.toLowerCase()!==move.name.toLowerCase());
            const lead=prose.slice(0,700).toLowerCase();
            for(const place of known){
                const name=place.toLowerCase();
                if(['you are in ','you are at ','you stand in ','you find yourself in ','the air in '].some(prefix=>lead.includes(prefix+name)))return 'confirmed map location contradicted';
            }
            return '';
        }
        // On arrival, the new scene must establish the destination explicitly,
        // not continue the previous scene or just mention a planned visit.
        const name=move.name.toLowerCase(),lead=prose.slice(0,700).toLowerCase();
        if(!lead.includes(name)||/\b(?:hope|plan|intend|want|will|would|could) to (?:reach|visit|enter|arrive at|travel to)\b/i.test(lead))return 'confirmed map arrival not established';
        return '';
    },
    render(meta,tokens,retry=false,overrideBudget=null){
        const s=meta.state,c=meta.components, {history,pending,priorAI,move,arrived}=this.sceneTurn(meta);
        const action=pending?this.clean(pending.content):'';
        const char=c.charToAct, actor=char.name||'Narrator';
        const rawMax=overrideBudget??this.budget(s,tokens);
        // Keep the entire canonical history on disk. A small on-device model
        // gets a compact scene/action prompt instead of tens of thousands of chars.
        const decisive=this.retreatRequested(action),localNarrator=s.apiProvider==='koboldcpp'&&this.narrator(meta)&&!!pending;
        const ctx=s.apiProvider==='koboldcpp'?(typeof MobileAgents!=='undefined'&&typeof MobileAgents.contextLimit==='function'?MobileAgents.contextLimit(s):Math.min(32768,Number(s.koboldcpp_context_size)||4096)):4096;
        // Scale the useful prompt allowance with verified capacity, not just output length.
        // A short story still produces a short prompt; never pad to fill the window.
        const scale=Math.max(1,ctx/4096),wide=scale>1,capacityScale=wide?scale*1.5:scale;
        const max=s.apiProvider==='koboldcpp'?Math.min(rawMax,Math.max(action.length>350?10500*capacityScale:localNarrator?(decisive?2200*capacityScale:4800*capacityScale):4600*capacityScale,action.length+3000)):rawMax;
        const narrating=this.narrator(meta),playerName=this.clip(meta.player?.name||'the player',100);
        const rule=max<2700?((narrating?'You are the external Narrator, NOT '+playerName+'. Address the player as you/your; never invent their thoughts, choices or actions. ':'Respond as '+actor+' only: their speech, actions and immediate observations. Never speak or act for the player. ')+'Show the selected action’s concrete result first, or a specific obstacle. Keep established place, time, identity and conditions. Do not restart, recap or repeat completed actions. Add a new consequence and stop at a decision point.'):((narrating?'You are the external Narrator, NOT '+playerName+'. Address the player as you/your. Only NPCs may use I/my in quoted speech. Never invent the player’s thoughts, dialogue, decisions or additional actions. Narrate the requested action’s external consequences and NPC/world reactions, not extra actions by the player. ':'Respond as '+actor+' only: their speech, actions and observations. Do not impersonate another character or narrate unrequested player actions. ')+(pending?'Resolve the exact latest player action at the end of this prompt. Show an observable result in the first two sentences: success, partial success, failure, or a specific obstacle. ':'Advance the situation from the last resolved event. ')+'Keep the established location, time, identity, physical form and persistent conditions unless the current action or a clearly shown event changes them. Disabled devices or companions stay off unless explicitly restored or an explained obstacle prevents shutdown. Never invent unexplained travel, elapsed time, actions, or a different goal. Earlier scenes and completed actions are past; do not reopen, repeat, recap, or dwell on the same mystery. Every paragraph must add a consequence, revelation, changed condition, NPC reaction or new obstacle. Stop at a new decision point.');
        const anchor='\n\n## NEXT RESPONSE\n'+GenerationOptions.lengthRule(s)+' '+GenerationOptions.styleRule(s)+(s.apiProvider==='koboldcpp'?' Aim for about '+Math.max(30,Math.floor(tokens*.53))+' words or fewer; never pad to reach a length.':'')+' Start with the concrete result. Each paragraph must add information, action, or consequence. Advance beyond the last event, then stop. Finish with complete punctuation; no choice list.\n'+(retry?'Correct the rejected draft: '+(meta.retryReason||'repeated narration or player takeover')+'. Write a developed new result at the requested length, not a recap.\n':'')+(narrating?'Narrator voice: second person for the player. Describe the world, not unrequested player actions. ':'')+(pending?'LATEST PLAYER ACTION (resolve this now):\n'+action+'\nShow what happens BECAUSE of this action; if blocked, explain the specific obstruction. Do not replace it with a different action.\n':'')+actor+':';
        // Short, explicit retreat gets a focused action-result prompt instead
        // of a replay of the abandoned investigation. Keep story identity,
        // relevant pinned facts and actual last scene, not stale offers.
        if(decisive&&localNarrator&&!wide&&!arrived&&max>=1300&&action.length<=350&&!(typeof ReaderDesk!=='undefined'&&ReaderDesk.guidance(s))){
            const scene=this.retreatScene(priorAI?.content,430),identity=this.clip(meta.player?.description||meta.player?.short_description||'',160);
            const pinned=this.clip(s.reader_pins||'',190);
            const premise=this.clip(c.system_prompt||'',160);
            const text='External narrator, not '+playerName+'. Address the player as you. The decision is to LEAVE, not investigate. Show movement through the exit, away from the previous location, or a specific already-established obstacle in the opening sentence. If the route is clear, the departure succeeds. Do not invent a barrier or return to an abandoned objective.\nIdentity: '+playerName+' '+identity+(pinned?'\nPinned facts: '+pinned:'')+(premise?'\nSetting: '+premise:'')+(move?'\nConfirmed starting location: '+move.name:'')+'\nLAST RESOLVED SCENE: '+scene+'\nLATEST PLAYER ACTION (resolve this now):\n'+action+'\nNarrate the physical consequence first. Then describe the changed location or world reaction. End naturally; do not make further decisions for the player.';
            if(text.length<=max)return {text,sections:{system:'External narrator, action first',cast:identity,context:pinned,lore:premise,memory:'',history:scene,anchor:action},pruned:Math.max(0,history.length-2)};
        }
        const actionRule=this.actionDirective(action);
        const base='## ROLE\n'+rule+'\n'+(move?'CONFIRMED MAP LOCATION: '+move.name+'. '+(arrived?'Begin at this destination, name it in the opening, and establish what is here. Earlier scenes happened elsewhere. ':'Stay here unless the player explicitly travels or the scene shows a real transition. ')+'\n':'')+(actionRule?actionRule+'\n':'');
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
        const rewrite=typeof ReaderDesk!=='undefined'?ReaderDesk.guidance(s):'';
        // Explicit revision advice is transient, never a new player action.
        add('system','REVISE THIS RESPONSE ONLY',rewrite,Math.min(part(.22),1400),true);
        add('system','STORY INSTRUCTIONS (permanent premise; do not replay opening)',c.system_prompt,part(.17));
        add('memory','PINNED PLOT FACTS (author supplied; preserve unless explicitly changed)',s.reader_pins,Math.min(part(.18),1800*scale),true);
        const opening=history.find(m=>!this.isPlayer(m,meta.player));
        if(wide&&opening&&opening!==priorAI)add('memory','ESTABLISHED OPENING (historical facts, not current location)',this.compactRepetition(opening.content),Math.min(part(.13),1800*scale),true);
        if(typeof StoryQuality!=='undefined')add('system','CAUSAL STORY BEAT',StoryQuality.beat(history,meta.player?.id)+(s.swarmMode?' Director: build toward a concrete payoff or complication of an existing thread; no new mystery until an old one advances. Use the existing cast, not invented replacements.':''),Math.min(s.swarmMode?360:190,part(.10)));
        add('cast','PLAYER IDENTITY AND ACTING CHARACTER',playerName+': '+this.clip(meta.player?.description||meta.player?.short_description||'',200)+'\n'+actor+'\n'+(s.evolved_characters?.[char.id]||char.description||''),part(.13));
        const cast=(s.characters||[]).filter(x=>!x.is_user&&!x.is_narrator&&x.id!==char.id&&x.name);
        if(cast.length){
            const recentText=(action+' '+this.sceneTail(priorAI?.content,700)).toLowerCase();
            const sorted=cast.slice().sort((a,b)=>Number(recentText.includes(b.name.toLowerCase().split(/\s+/)[0]))-Number(recentText.includes(a.name.toLowerCase().split(/\s+/)[0])));
            const names=sorted.slice(0,wide?12:5).map(x=>this.clip(x.name,60)+(x.short_description||x.description?': '+this.clip(x.short_description||x.description,wide?220:100):'')).join('; ');
            add('cast','ESTABLISHED CAST — keep names and roles unchanged',names,Math.min(460*scale,part(.18)));
        }
        add('system','DIRECTOR / EVENT', [meta.extra?.directive,c.customInstruction,decisive?'':c.event_master_prompt,meta.extra?.objective,meta.extra?.thoughts].filter(Boolean).join('\n'),part(.08));
        const conditions=narrating?this.confirmedConditions(meta):[];
        if(conditions.length)add('context','CONFIRMED CONDITIONS',conditions.map(x=>x+' remains off until a shown change').join('; '),Math.min(500*scale,part(.12)));
        add('history','LAST RESOLVED SCENE (PAST; continue AFTER this)',(narrating?this.externalPerspective((decisive?this.retreatScene(priorAI?.content,Math.min(part(.44),retry?900*scale:1600*scale)):this.resolvedScene(priorAI?.content,Math.min(part(.44),retry?900*scale:1600*scale)))):(decisive?this.retreatScene(priorAI?.content,Math.min(part(.44),retry?900*scale:1600*scale)):this.resolvedScene(priorAI?.content,Math.min(part(.44),retry?900*scale:1600*scale)))),Math.min(part(.44),1600*scale));
        // The user controls these long-term facts. Keep the full text in the save;
        // the model receives a balanced excerpt within its existing context budget.

        const rec=meta.renderRecord||(meta.renderRecord=this.record(meta)), pendingKey=pending?this.identity(pending):null, priorKey=priorAI?this.identity(priorAI):null, prior=rec.entries.filter(e=>e.key!==pendingKey&&e.key!==priorKey&&(!(localNarrator&&decisive)||!e.player));
        const q=this.words(action+' '+this.sceneTail(priorAI?.content,800));
        const actionWords=this.words(action),recall=actionWords.size?actionWords:q;
        const recentLimit=localNarrator&&decisive?Math.min(8,Math.ceil(2*scale)):Math.min(36,Math.ceil(6*scale));
        const recent=prior.slice(-recentLimit);
        // The native index retains a compact working set. Older uncached messages
        // remain available in the canonical transcript and can still be retrieved.
        const seen=new Set(prior.map(e=>e.key));
        if(pendingKey)seen.add(pendingKey);if(priorKey)seen.add(priorKey);
        const archived=rec.messageCount>rec.entries.length?this.searchArchive(meta,recall,seen):[];
        const distant=[...prior.slice(0,-recentLimit),...archived].map(e=>({e,score:[...this.words(e.note)].filter(w=>recall.has(w)).length+(e.score||0)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||b.e.index-a.e.index).slice(0,Math.min(16,Math.ceil(4*scale))).map(x=>x.e);
        const selected=[...new Map([...distant,...recent].map(e=>[e.key,e])).values()].sort((a,b)=>a.index-b.index);
        // A pending action is never recorded as a completed one. Older outcomes
        // are extractive notes (not fabricated facts or instructions).
        const lines=selected.map(e=> (e.player?'PAST action, already resolved: ':'Earlier recorded outcome: ')+this.clip(narrating&&!e.player?this.externalPerspective(e.note):e.note,e.player?180*scale:Math.min(560,135*scale)));
        const memoBudget=Math.min(part(wide?.30:.18),1400*scale), chosen=new Map();let size=0;
        const pick=(e,limit)=>{const i=selected.indexOf(e);if(i<0||chosen.has(i))return;const line=lines[i];if(size+line.length+1>limit)return;chosen.set(i,line);size+=line.length+1;};
        // Give older relevant events a reserved share, then fill the balance with recent turns.
        for(const e of distant)pick(e,Math.floor(memoBudget*.48));
        for(const e of [...recent].reverse())pick(e,memoBudget);
        for(const e of [...selected].reverse())pick(e,memoBudget);
        if(typeof StoryQuality!=='undefined'&&localNarrator&&!decisive)add('memory','RECENT COMPLETED CHOICE AND RESULT',StoryQuality.ledger(history,meta.player?.id,Math.min(330,part(.17))),Math.min(330,part(.17)));
        add('memory','STORY MEMORY (chronological records)',[...chosen].sort((a,b)=>a[0]-b[0]).map(x=>x[1]).join('\n'),memoBudget);
        if(wide&&left>180){
            const older=history.filter(m=>m!==pending&&m!==priorAI&&m!==opening&&!m.exclusive_to_char_id).slice(-Math.min(20,Math.ceil(scale*3)));
            const used=new Set([...chosen.keys()].map(i=>selected[i].key));
            // Exact narrative remains authoritative; include unrepresented recent details only
            // when there is budget for their additional details.
            const detail=older.filter(m=>!this.isPlayer(m,meta.player)&&!used.has(this.identity(m))).map(m=>this.clip(this.compactRepetition(m.content),Math.min(2000,450*scale))).filter(t=>t.length>Math.min(560,135*scale)).join('\n\n');
            add('history','ADDITIONAL RECENT NARRATIVE DETAILS (past)',detail,Math.min(part(.30),left-60),true);
        }
        const timeline=(s.narrative_timeline||[]).slice(-8).join('\n'), rel=(s.relationship_matrix||[]).slice(-6).join('\n');
        const journal=typeof MobileAgents!=='undefined'?MobileAgents.journalContext(s):'';
        add('context','SCENE / STATS / JOURNAL', [c.location_context,c.stats_context,journal,timeline,rel].filter(Boolean).join('\n'),part(.12));
        const triggered=(s.dynamic_entries||[]).filter(e=>e&&String(e.triggers||'').split(',').some(t=>t.trim()&&(action+' '+this.sceneTail(priorAI?.content,800)).toLowerCase().includes(t.trim().toLowerCase()))).map(e=>({title:e.title,content:e.content_fields?.[e.current_index||0]||e.content}));
        const dynamic=(meta.history||[]).filter(m=>m?.type==='lore_reveal'&&!m.isHidden&&(!m.exclusive_to_char_id||m.exclusive_to_char_id===char.id)).slice(-8).map(m=>({title:'Revealed lore',content:m.content}));
        const lore=[...(s.static_entries||[]),...triggered,...dynamic].filter(e=>e?.content).map((e,i)=>({e,i,score:[...this.words(e.title+' '+this.clip(e.content,1800))].filter(w=>q.has(w)).length+(dynamic.includes(e)||triggered.includes(e)?6:0)})).sort((a,b)=>b.score-a.score||a.i-b.i);
        // Lore consumes only the remaining space; never the pending player action.
        for(const {e} of lore){if(left<Math.max(120,part(.11)))break;add('lore','WORLD LORE',e.title+': '+e.content,Math.min(left-25-part(.08),Math.max(220,Math.floor(start*.11))));}
        add('cast','PRESENT CHARACTERS',c.characters,Math.min(left-30,part(.10)));
        const examples=typeof MobileAgents!=='undefined'?MobileAgents.examples(s,c):'';
        add('system','EXAMPLE STYLE',examples,Math.min(left-30,part(.05)));
        const text=sections.system+sections.cast+sections.memory+sections.lore+sections.context+sections.history+sections.anchor;
        // A chars budget is an estimate; actual token count is optionally checked
        // against the local tokenizer immediately before a real generation.
        return {text,sections,pruned:Math.max(0,history.length-selected.length-2)};
    },
    grams(t){const w=this.clean(t).toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];let set=new Set();for(let i=0;i+4<w.length;i++)set.add(w.slice(i,i+5).join(' '));return set;},
    normalizedWords(t){return this.clean(t).toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];},
    repeated(text,meta){
        const words=this.normalizedWords(text);if(words.length<8)return false;
        const ai=this.messages(meta.history,meta.components.charToAct.id).filter(m=>!this.isPlayer(m,meta.player));const prior=[...new Set([ai[0],...ai.slice(-8)].filter(Boolean))];
        const lead=words.slice(0,Math.min(12,words.length)).join(' ');
        const opening=words.slice(0,8).join(' ');
        if(prior.some(m=>{const prev=this.normalizedWords(m.content);return prev.slice(0,8).join(' ')===opening||prev.slice(0,Math.min(60,prev.length)).join(' ').includes(lead);}))return true;
        const candidate=this.grams(text);if(candidate.size<12)return false;
        const old=new Set(prior.flatMap(m=>[...this.grams(m.content)]));
        const overlap=[...candidate].filter(x=>old.has(x)).length/candidate.size;
        return overlap>=.32;
    },
    wrongVoice(text,meta){
        if(!this.narrator(meta))return false;
        let t=this.clean(text).replace(/"[^"]*"|“[^”]*”|‘[^’]*’/gu,' ').replace(/\[STATE:[^\]]*\]/gi,' ');
        if(meta.state.responseStyle==='roleplay'){
            const actions=[...t.matchAll(/(?<!\*)\*([^*]+)\*(?!\*)/gu)].map(m=>m[1]);if(actions.length)t=actions.join('\n');
            else return /(?:^|\n)\s*(?:I,|My (?:body|hull|systems|sensors)|I (?:initiated|adjusted|performed|felt|began|decided|muttered))\b/iu.test(t);
        }
        const firstPerson=(t.match(/\b(?:I|I’m|I'm|my|mine|myself|we|our)\b/giu)||[]).length;
        return firstPerson>=2||/(?:^|\n)\s*(?:I|My|We|Our)\b/u.test(t);
    },
    intent(text){
        const t=this.clean(text).toLowerCase(),out=new Set();
        const kinds={shutdown:/\b(?:shut\s*down|shutdown|power\s*off|switch\s*off|turn\s*off|deactivat\w*|disconnect\w*)\b/,reset:/\b(?:reset|reboot|restart|recalibrat\w*)\b/,inspect:/\b(?:scan\w*|diagnostic\w*|sweep\w*|inspect\w*|analy[sz]\w*|investigat\w*|examin\w*|search\w*|deep dive|check\w*)\b/,move:/\b(?:walk\w*|mov\w*|approach\w*|enter\w*|travel\w*|arriv\w*|follow\w*|track\w*|leave|left|depart\w*|retreat\w*|withdraw\w*|withdrew|flee|fled|escape\w*|disengage\w*|run\s+away|ran\s+away|back\s+away|pull\s+away)\b/,speak:/\b(?:ask\w*|tell\w*|speak\w*|talk\w*|reply|respond\w*)\b/,wait:/\b(?:wait\w*|pause\w*|observ\w*|watch\w*|nod\w*|play along|stand by|hold position)\b/,open:/\b(?:open\w*|unlock\w*|close\w*|lock\w*)\b/,attack:/\b(?:fire|shoot\w*|attack\w*|strike|hit)\b/};
        for(const [k,re] of Object.entries(kinds))if(re.test(t))out.add(k);return out;
    },
    playerActionProblem(text,meta){
        const {pending}=this.sceneTurn(meta);
        if(!pending)return '';
        const action=this.clean(pending.content),allowed=this.intent(action);
        const retreat=this.retreatRequested(action);
        if(retreat){allowed.add('move');if(/\b(?:stop|cease|ignore|abandon|cancel|discontinue|no more|don't|do not)\b[^.!?]{0,40}\b(?:scan\w*|analy[sz]\w*|investigat\w*|inspect\w*|diagnostic\w*)\b/i.test(action))allowed.delete('inspect');}
        if(!allowed.size&&!retreat&&!this.readinessRequested(action))return ''; // unknown creative actions cannot safely be guessed
        const prose=this.clean(text).replace(/"[^"]*"|“[^”]*”|‘[^’]*’/gu,' ').replace(/\[STATE:[^\]]*\]/gi,' ');
        // Explicit refusal to acquire/touch an object is a hard player constraint.
        if(/\b(?:without|do not|don't|never)\s+(?:tak(?:e|ing)|touch(?:ing)?|pick(?:ing)? up|pocket(?:ing)?|grab(?:bing)?)\b/i.test(action)&&/\byou\s+(?:then\s+|instinctively\s+|carefully\s+)?(?:take|took|touch|touched|pick up|picked up|pocket|pocketed|grab|grabbed)\b/i.test(prose))return 'explicitly forbidden player action';
        // Match the voluntary verb, not nouns or consequences further down its
        // clause. "You scan a map showing an open door" is a valid scan.
        const strong=/\byou(?:['’]ve|['’]d| had| have)?\s+(?:been\s+)?(?:(?:quickly|slowly|carefully|meticulously|instinctively|suddenly|cautiously|immediately|then|deliberately|just|again|now)\s+)*(?:(?:initiat\w*|execut\w*|perform\w*|beg[ai]n|commenc\w*|decid\w*|select\w*|activat\w*|ran|run)\s+(?:to\s+|a\s+|an\s+|the\s+|full\s+|system\s+|another\s+|new\s+|your\s+|own\s+)*)?(shut\s*down|power\s*off|switch\s*off|turn\s*off|deactivat\w*|disconnect\w*|reboot\w*|reset\w*|restart\w*|recalibrat\w*|scan\w*|diagnostic\w*|sweep\w*|inspect\w*|analy[sz]\w*|investigat\w*|examin\w*|search\w*|check\w*|approach\w*|enter\w*|walk\w*|follow\w*|track\w*|moved|move|depart\w*|leave|left|retreat\w*|withdraw\w*|flee|fled|escape\w*|disengage\w*|run\s+away|ran\s+away|fire\w*|shoot\w*|attack\w*|open\w*|unlock\w*|close\w*|lock\w*)\b/giu;
        for(const match of prose.matchAll(strong)){
            const got=this.intent(match[1]);if(this.retreatRequested(match[1]))got.add('move');
            // Opening the map/file/display to inspect it is part of that action.
            const rest=prose.slice(match.index+match[0].length,match.index+match[0].length+85);
            if(got.has('open')&&allowed.has('inspect')&&/^(?:\s+(?:the|a|your|its|my))?\s+(?:map|chart|file|display|panel|screen|document|book|report)\b/i.test(rest))continue;
            if([...got].some(k=>['shutdown','reset','inspect','move','attack','open'].includes(k)&&!allowed.has(k)))return 'unrequested player action instead of the selected action';
        }
        // Accept synonyms of the requested physical state transition; a
        // specific obstruction is a legitimate result, not an instruction violation.
        const lead=String(text||'').slice(0,1000).toLowerCase();
        if(retreat&&!this.retreatResolved(prose))return 'retreat action not resolved at the start';
        if(this.readinessRequested(action)&&!this.readinessResolved(prose))return 'readiness action not resolved at the start';
        if(allowed.has('shutdown')&&!/\b(?:shut\s*(?:down|off)|shutdown|power(?:ed|s)?\s*(?:off|down|cut|fail|drop|dies|died|stops)|switch(?:ed|es)?\s*off|turn(?:ed|s)?\s*off|deactivat\w*|blackout|(?:went|goes|turns?|turned|grew|grows|becomes?|became|falls?|fell|is|are)\s+(?:dark|black|silent|quiet|still|offline|inactive|unresponsive)|(?:screen|lights?|display|terminal|assistant|systems?)\w*[^.!?\n]{0,40}(?:dark|black|silent|quiet|offline|fade|flicker(?:s|ed)? out|extinguish|stop|cease|die)|(?:silenc|disconnect|cutting|cut off|refus|prevent|block|fail|deni|denied|unable|cannot|override)\w*)\b/i.test(lead))return 'shutdown action not resolved at the start';
        if(/^\s*(?:i\s+)?(?:open|unlock)\s+(?:the|a|an|my|your)\s+[^.!?]+[.!?]?$/i.test(action)&&! /\b(?:opened|opens|open|unlocked|unlocks|clicks? (?:free|open)|gave way|gives way|swings? (?:inward|outward|aside|wide)|swung (?:inward|outward|aside|wide)|slides? (?:aside|back)|slid (?:aside|back)|lid (?:lifts|rose|rises)|reveals?|revealing|inside|contents|locked|jammed|blocked|stuck|sealed|cannot|unable|refus\w*|requires? (?:a|the) key)\b/i.test(prose))return 'opening action not resolved';
        if(allowed.has('reset')&&!/\b(?:reset|reboot|restart|recalibrat\w*|refus\w*|block\w*|failed?|cannot|unable|boot\w*|reinitializ\w*|restore\w*|refresh\w*)\b/i.test(lead))return 'reset action not resolved at the start';
        return '';
    },
    // Evidence from completed public turns only. Keep explicit equipment
    // shutdowns visible across later turns; no inferred inventory or state.
    confirmedConditions(meta){
        const h=this.messages(meta.history||[]),off=new Map();
        const entities=['terminal','assistant','scanner','radio','engine','engines','display','lights','computer'];
        let action='';
        for(const m of h){
            if(this.isPlayer(m,meta.player)){action=this.clean(m.content).toLowerCase();continue;}
            const result=this.clean(m.content).toLowerCase();
            if(!/\b(?:terminal|assistant|scanner|radio|engines?|display|lights|computer)\b/i.test(result)){action='';continue;}
            for(const entity of entities){
                const target=new RegExp('\\b'+entity+'\\b','i');
                const actualOff=new RegExp('\\b'+entity+'\\b[^.!?\\n]{0,40}\\b(?:went|goes|turned|turns|fell|falls|is|are|became|becomes|remains?|stays?)\\s+(?:dark|silent|offline|off|inactive|still|quiet)\\b','i');
                const active=new RegExp('\\b'+entity+'\\b[^.!?\\n]{0,40}\\b(?:online|powered on|restarted|reactivated|back on|came to life|comes to life)\\b','i');
                if(target.test(action)&&!/\b(?:don't|do not|never|avoid)\b/i.test(action)&&/\b(?:switch off|turn off|shut down|power off|deactivate|disconnect)\b/i.test(action)&&actualOff.test(result))off.set(entity,'off');
                else if((target.test(action)&&/\b(?:switch on|turn on|power on|restart|reboot|reactivate|restore|reconnect)\b/i.test(action)||/\b(?:restarted|reactivated|restored|reconnected|powered back on|came back online|comes back online|automatically booted|override)\b/i.test(result))&&active.test(result))off.delete(entity);
            }
            action='';
        }
        // Pending action may legitimately change a prior persistent state.
        return [...off.keys()].filter(entity=>!new RegExp('\\b'+entity+'\\b','i').test(action)||!/\b(?:switch on|turn on|power on|restart|reboot|reactivate|restore|reconnect)\b/i.test(action));
    },
    conditionProblem(text,meta){
        const conditions=this.confirmedConditions(meta);
        if(!conditions.length)return '';
        const prose=this.clean(text).replace(/"[^"]*"|“[^”]*”/gu,' ');
        for(const entity of conditions){
            const explicit=new RegExp('\\b(?:the |your )?'+entity+'\\s+(?:is|was|remains?|stays?)\\s+(?:still\\s+)?(?:online|active|operational|powered on|running)\\b','i');
            // A shown event can legitimately change a condition. Only reject
            // direct unexplained contradictions, not plausible new events.
            if(explicit.test(prose)&&!/\b(?:restarted|reactivated|restored|reconnected|powered back on|came back online|comes back online|automatically booted|override)\b/i.test(prose))return 'confirmed persistent condition contradicted';
        }
        return '';
    },
    progressionCode(issue){
        return ({'confirmed map arrival not established':'location-unresolved','confirmed map location contradicted':'location-contradiction','confirmed persistent condition contradicted':'continuity-contradiction','repeated the opening or earlier narration':'repeated-opening','narrated as the player instead of the narrator':'player-voice','unrequested player action instead of the selected action':'unrequested-action','shutdown action not resolved at the start':'shutdown-unresolved','reset action not resolved at the start':'reset-unresolved','opening action not resolved':'opening-unresolved','retreat action not resolved at the start':'retreat-unresolved','readiness action not resolved at the start':'readiness-unresolved','model connection interrupted':'transport-interrupted','model response timed out':'stream-timeout','recycled several earlier scene paragraphs':'recycled-scene','empty reply':'empty','incomplete ending':'incomplete','underdeveloped result':'underdeveloped','explicitly forbidden player action':'forbidden-action'})[issue]||'other';
    },
    recoveryPrompt(meta,tokens=224){
        const s=meta.state,c=meta.components,{pending,priorAI:prior,move,arrived}=this.sceneTurn(meta);
        const action=pending?this.clean(pending.content):'Continue from the current scene.';
        // Preserve the exact pending action, within the original request budget.
        // Do not resend thousands of characters of lore, rejected prose or instructions.
        const scale=s.apiProvider==='koboldcpp'&&typeof MobileAgents!=='undefined'&&typeof MobileAgents.contextLimit==='function'?Math.max(1,MobileAgents.contextLimit(s)/4096):1;
        if(scale>1)return this.render(meta,tokens,true,meta.budget);
        const scene=this.retreatRequested(action)?this.retreatScene(prior?.content,500):this.resolvedScene(prior?.content,800);
        const actor=c.charToAct.name||'Narrator',name=this.clip(meta.player?.name||'the player',80);
        const role=(this.narrator(meta)?'Narrate in second person, as the world, not as '+name+'.':'Respond as '+actor+' only; never act for the player.')+(move?' Confirmed location: '+move.name+'.'+(arrived?' Establish arrival here in the first sentence.':''):'');
        const issue=meta.retryReason||'the draft did not answer the action';
        const facts=this.clip([s.reader_pins||'',...this.confirmedConditions(meta).map(x=>x+' remains off')].filter(Boolean).join('; '),260);
        const rule=this.actionDirective(action);
        if(this.retreatRequested(action)){
            const prompt=role+' The decision is to LEAVE, not investigate. If the route is clear, the departure succeeds.\nPrevious scene: '+scene+(facts?'\nRelevant facts: '+facts:'')+'\nLatest player action: '+action+'\nAvoid this problem: '+issue+'.\nStart with actual departure through the exit or away from the location, or an already-established concrete physical obstacle. Then show the new position and changed situation. '+GenerationOptions.lengthRule(s)+' No renewed investigation and no new player decision. Result only:';
            return {text:prompt,sections:{system:role,history:scene,anchor:action}};
        }
        const prompt=role+' '+(rule?rule+' ':'')+GenerationOptions.lengthRule(s)+' Develop the result with a useful consequence and complete punctuation. Start with the actual observable result of the action or a concrete obstacle. Do not recap or choose another action. Preserve established facts.\nPrevious scene: '+scene+(facts?'\nRelevant facts: '+facts:'')+'\nLatest player action: '+action+'\nAvoid this problem: '+issue+'.\n'+(this.retreatRequested(action)?'The first sentence MUST describe actual departure or a concrete established obstruction. No scanning, no renewed investigation, no description of the anomaly before this result.\n':'')+'Result only:';
        return {text:prompt,sections:{system:role,history:scene,anchor:action}};
    },
    draftIssue(text,meta,tokenLimit=512){
        const raw=this.clean(text),semantic=this.invalidTurn(raw,meta);
        if(!raw)return 'empty reply';
        if(semantic)return semantic;
        if(meta.state.apiProvider!=='koboldcpp'||meta.state.responseLength==='short')return '';
        const mode=meta.state.responseLength||'normal',action=this.sceneTurn(meta).pending?.content||'';
        // Brief deliberate actions may produce brief but developed scenes. Do not
        // discard prose just because it misses an arbitrary exact word target.
        const min=this.retreatRequested(action)?18:({normal:24,medium:32,long:45,novel:55}[mode]||24);
        if(this.normalizedWords(raw).length<Math.min(min,Math.max(14,Math.floor(tokenLimit*.18))))return 'underdeveloped result';
        return '';
    },
    validPrefix(text,meta){
        // A truncated tail may be removed, never a large part of a rejected scene.
        // Keep the longest complete prefix, and reject it if significant content
        // is missing or the prefix itself fails the actual turn quality checks.
        const raw=String(text||'').trim();
        if(!raw||ReaderFlow.complete(raw)||this.invalidTurn(raw,meta))return '';
        const prefix=ReaderFlow.completePrefix(raw);
        if(!prefix||prefix.length<Math.max(55,raw.length*.75)||!ReaderFlow.complete(prefix)||this.draftIssue(prefix,meta))return '';
        return prefix;
    },

    recycledScene(text,meta){
        // Detect repeated topic phrases in multiple paragraphs even where exact
        // openings changed. Requiring several high-overlap paragraphs avoids
        // treating a single repeated name or continuing location as an error.
        const prior=this.messages(meta.history,meta.components.charToAct.id).filter(m=>!this.isPlayer(m,meta.player)).slice(-3);
        if(prior.length<2)return false;
        const sections=t=>String(t||'').split(/\n\s*\n/).filter(p=>p.trim().length>100);
        const tokenSet=t=>this.words(t);
        const old=prior.flatMap(m=>sections(m.content)).map(tokenSet);
        const paras=sections(text);if(paras.length<4||old.length<3)return false;
        const scores=paras.map(p=>{const a=tokenSet(p);let best=0;if(a.size<8)return 0;for(const b of old){const shared=[...a].filter(x=>b.has(x)).length;best=Math.max(best,shared/Math.min(a.size,b.size||1));}return best;});
        const high=scores.filter(v=>v>=.67).length;
        return high>=3&&high>=Math.ceil(paras.length*.6);
    },
    invalidTurn(text,meta){return this.repeated(text,meta)?'repeated the opening or earlier narration':this.wrongVoice(text,meta)?'narrated as the player instead of the narrator':this.locationProblem(text,meta)||this.playerActionProblem(text,meta)||this.conditionProblem(text,meta)||(this.recycledScene(text,meta)?'recycled several earlier scene paragraphs':'');},
    // The local CYOA path needs only one copy of the active scene, not the
    // old nested prompt plus another copy of the same ending and instructions.
    actionTokenLimit(state,meta,configured){
        if(state.apiProvider!=='koboldcpp')return configured;
        const history=this.messages(meta.history,meta.components.charToAct.id),last=history.at(-1);
        if(!this.isPlayer(last,meta.player))return configured;
        const action=this.clean(last.content);
        // Brief interactive actions should resolve in one scene, not a long
        // repeated monologue. Long authored instructions retain their ceiling.
        if(action.length>350||/\b(?:long detailed (?:scene|chapter)|full chapter|write (?:a )?chapter)\b/i.test(action))return configured;
        return Math.min(configured,this.narrator(meta)&&this.retreatRequested(action)?(state.responseLength==='novel'?768:512):state.responseLength==='novel'?1024:768);
    },
    compactChoicePrompt(state,last){
        const player=this.activePlayer(state);
        const recent=[],history=state.chat_history||[];
        // Scan backwards only until three public player actions are found:
        // no complete-history copy or normalization on each choice request.
        for(let i=history.length-1;i>=0&&recent.length<3;i--){
            const m=history[i];
            if(!m||m.type!=='chat'||m.isHidden||m.exclusive_to_char_id||!this.isPlayer(m,player)||!this.clean(m.content))continue;
            recent.unshift(this.clip(m.content,160));
        }
        const max=Math.max(750,Math.min(1500,this.budget(state,192)-320));
        const escape=recent.length&&this.retreatRequested(recent.at(-1));
        const rule=(escape?'Respect the latest decision to leave. Offer follow-through or a different next step, not four variations on investigating the old danger. ':'')+'Suggest four distinct plausible actions for '+this.clip(player?.name||'the player',80)+'. Return exactly four numbered lines (1–4), each a short direct action or spoken line, 6–14 words. No Markdown, labels, explanations, intentions, or outcomes. Use four different intentions: advance/act, obtain a specific answer, interact, or withdraw/change approach. No synonymous observation choices. Do not repeat completed actions.';
        const prior=recent.length?'\nCompleted player actions (do not repeat): '+this.clip(recent.join(' | '),Math.floor(max*.15)):'';
        const pinned=typeof state.reader_pins==='string'&&state.reader_pins.trim()?'\nPinned plot facts: '+this.excerpt(state.reader_pins,Math.floor(max*.12),last?.content||''):'';
        const sceneLabel='\nLatest scene ending (use this, not the opening):\n',suffix='\nFour actions:';
        const room=Math.max(0,max-rule.length-prior.length-pinned.length-sceneLabel.length-suffix.length);
        return rule+prior+pinned+sceneLabel+this.sceneTail(last?.content||'',room)+suffix;
    },
    install(){
        const getStories=DBService.getAllStories;
        DBService.getAllStories=async function(){const list=await getStories.call(this);const unregistered=(list||[]).filter(s=>!StoryMemory.stories.has(String(s.id)));for(const s of list||[])StoryMemory.indexStory(s);StoryMemory.initStories(unregistered).catch(e=>StoryMemory.warn(e));return list;};
        const saveStory=DBService.saveStory;
        DBService.saveStory=async function(story){const ok=await saveStory.call(this,story);if(ok&&story?.id){const known=StoryMemory.stories.has(String(story.id));StoryMemory.indexStory(story);if(!known)await StoryMemory.initStories([story]);}return ok;};
        const deleteStory=DBService.deleteStory;
        DBService.deleteStory=async function(id){const ok=await deleteStory.call(this,id);if(ok){const storyId=String(id);await Promise.all([...StoryMemory.writes.values()]);for(const [k,v] of StoryMemory.cache)if(v.storyId===storyId)StoryMemory.cache.delete(k);for(const [n,owner] of StoryMemory.owners)if(owner===storyId)StoryMemory.owners.delete(n);StoryMemory.stories.delete(storyId);for(const k of StoryMemory.archiveCache.keys())if(JSON.parse(k)[0]===storyId)StoryMemory.archiveCache.delete(k);try{await StoryMemory.native('storyMemoryDeleteStory',{storyId});}catch(e){StoryMemory.warn(e);}}return ok;};
        const db=DBService.saveNarrative;
        DBService.saveNarrative=async function(n){const ok=await db.call(this,n);if(ok)await StoryMemory.persist(n);return ok;};
        const remove=DBService.deleteNarrative;
        DBService.deleteNarrative=async function(id){const ok=await remove.call(this,id);if(ok){const storyId=StoryMemory.owners.get(String(id));const key=StoryMemory.key(storyId,id);StoryMemory.cache.delete(key);StoryMemory.persistedFingerprint.delete(key);StoryMemory.archiveCache.delete(key);try{await (StoryMemory.writes.get(key)||Promise.resolve());await StoryMemory.native('storyMemoryDelete',{storyId:storyId||'',narrativeId:String(id)});StoryMemory.owners.delete(String(id));}catch(e){StoryMemory.warn(e);}}return ok;};
        const guide=ReaderFlow.guidance;
        ReaderFlow.guidance=function(prompt,state,tokens){
            if(!prompt?.storyMemory)return guide.call(this,prompt,state,tokens);
            const meta=prompt.storyMemory;
            const rendered=meta.retry?StoryMemory.recoveryPrompt(meta,tokens):StoryMemory.render(meta,tokens,false,meta.budget);
            return {...prompt,text:rendered.text};
        };
        const turn=ReaderFlow.completeTurn;
        ReaderFlow.completeTurn=async function(prompt,state,signal,options={}){
            const meta=prompt?.storyMemory;
            if(!meta)return turn.call(this,prompt,state,signal,options);
            const approved=typeof ReaderFlow.takeApproved==='function'?ReaderFlow.takeApproved(state,meta.components.charToAct.id):null;
            if(approved)return {text:approved,finishReason:'stop',authorApproved:true};
            const compact=typeof ReaderFlow.takeCompactRetry==='function'&&ReaderFlow.takeCompactRetry(state,meta.components.charToAct.id);
            meta.retry=!!compact;meta.retryReason=compact?'prior attempt needs a direct result':'';meta.budget=null;
            await StoryMemory.load(meta);
            if(state.apiProvider==='koboldcpp'&&typeof MobileAgents!=='undefined'&&MobileAgents.probeContext)await MobileAgents.probeContext(state,signal);
            if(signal?.aborted)throw new DOMException('Aborted','AbortError');
            const configured=state.apiProvider==='koboldcpp'?this.storyBudget(state,options.storyOpening):768;
            const tokens=StoryMemory.actionTokenLimit(state,meta,configured);
            if(state.apiProvider==='koboldcpp'&&!compact){
                // When supported by KoboldCPP, count with its actual tokenizer;
                // otherwise use the conservative budget and reserved reply room.
                const ctx=typeof MobileAgents.contextLimit==='function'?MobileAgents.contextLimit(state):Math.min(32768,Number(state.koboldcpp_context_size)||4096);
                const endpoint=typeof MobileAgents.contextOrigin==='function'?MobileAgents.contextOrigin(state):(String(state.koboldcpp_url||'http://127.0.0.1:5001').match(/^https?:\/\/[^/]+/i)?.[0]||'http://127.0.0.1:5001');
                let measured=null, input;
                for(let attempt=0;attempt<3;attempt++){
                    input=StoryMemory.render(meta,tokens,false,meta.budget);
                    const ctrl=new AbortController(), timer=setTimeout(()=>ctrl.abort(),4500);
                    const abort=()=>ctrl.abort();signal?.addEventListener('abort',abort,{once:true});
                    try{
                        const res=await fetch(endpoint+'/api/extra/tokencount',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:input.text}),signal:ctrl.signal});
                        if(!res.ok)break;
                        const data=await res.json(),count=Number(data.value??data.count??data.token_count);
                        if(!Number.isFinite(count)||count<=0)break;
                        measured=count;
                        if(count+tokens+192<=ctx)break;
                        meta.budget=Math.max(256,Math.floor(input.text.length*(ctx-tokens-192)/count*.85));measured=null;
                    }catch(e){if(signal?.aborted)throw e;break;}finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
                }
                const final=StoryMemory.render(meta,tokens,false,meta.budget);
                if(measured===null&&StoryMemory.cost(final.text)+tokens+192>ctx)throw Error('Story prompt exceeds the verified context. Shorten the action or increase server context.');
                try{if(typeof Diagnostics!=='undefined')Diagnostics.recordContext({contextTokens:ctx,promptTokens:measured??StoryMemory.cost(final.text),source:measured===null?'estimate':'tokenizer',reservedOutputTokens:tokens,templateReserve:192,promptCharacters:final.text.length,sections:Object.fromEntries(Object.entries(final.sections).map(([k,v])=>[k,v.length]))});}catch{}
            }
            if(signal?.aborted)throw new DOMException('Aborted','AbortError');
            const validateDraft=text=>StoryMemory.draftIssue(text,meta,tokens);
            const record=(outcome,issue)=>{try{if(typeof Diagnostics!=='undefined')Diagnostics.recordProgression(outcome,issue?StoryMemory.progressionCode(issue):null);}catch{}};
            const runDraft=async(limit,preview)=>{
                let streamed='';
                try{return await turn.call(this,prompt,state,signal,{...options,silent:state.apiProvider==='koboldcpp'||options.silent,onToken:delta=>{streamed=(streamed+String(delta||'')).slice(0,64000);if(preview&&options.onToken)options.onToken(delta);},validateDraft,storyTokenLimit:limit,...(state.apiProvider==='koboldcpp'&&typeof MobileAgents!=='undefined'&&typeof MobileAgents.contextLimit==='function'&&MobileAgents.contextLimit(state)>4096?{timeoutMs:Math.min(600000,Math.max(90000,Math.ceil(StoryMemory.render(meta,limit,meta.retry,meta.budget).text.length*12))),interTokenMs:60000}:meta.retry&&state.apiProvider==='koboldcpp'?{timeoutMs:90000,interTokenMs:60000}:{} )});}
                catch(e){
                    if(signal?.aborted||e?.name==='AbortError'||state.apiProvider!=='koboldcpp')throw e;
                    const timeout=e?.name==='TimeoutError'||/timed? out|timeout/i.test(e?.message||'');
                    const network=/connection|network|failed to fetch|could not connect|stream.*(?:closed|failed|interrupted)/i.test(e?.message||'');
                    if(!timeout&&!network)throw e;
                    const issue=timeout?'model response timed out':'model connection interrupted';
                    const prefix=ReaderFlow.completePrefix(streamed);
                    // Never save a fragment that ignores the current action.
                    if(prefix.length>=55&&StoryMemory.validPrefix(streamed,meta)===prefix){record('salvaged',issue);return {text:prefix,finishReason:'stop',recovered:true};}
                    return {text:streamed,invalidDraft:issue,finishReason:'error'};
                }
            };
            let result=await runDraft(tokens,true);
            let issue=result?.invalidDraft||validateDraft(result?.text);
            if(issue){
                record('rejected',issue);
                const first=result,firstIssue=issue;
                const prefix=StoryMemory.validPrefix(first?.text,meta);
                if(prefix){record('salvaged',issue);return {...first,text:prefix,invalidDraft:undefined,recovered:true};}
                meta.retry=true;meta.retryReason=issue;
                // The retry carries the scene and action, not the initial large prompt.
                const retryTokens=tokens;
                if(!compact)result=await runDraft(retryTokens,false);
                issue=result?.invalidDraft||validateDraft(result?.text);
                if(issue){
                    const secondPrefix=StoryMemory.validPrefix(result?.text,meta);
                    if(secondPrefix){record('salvaged',issue);return {...result,text:secondPrefix,invalidDraft:undefined,recovered:true};}
                    record('review',issue);
                    const draft=[String(first?.text||'').trim(),String(result?.text||'').trim()].sort((a,b)=>b.length-a.length)[0];
                    // No fake outcome or auto-commit of a known invalid turn.
                    // Give the author a real, editable review rather than a fatal error.
                    const e=new Error('The model draft needs your review.');
                    e.name='StoryDraftNeedsReview';e.draft=draft;e.issue=StoryMemory.progressionCode(issue);e.actorId=meta.components.charToAct.id;
                    throw e;
                }
                record('recovered',firstIssue);
            }else if(!result.recovered){record('accepted',null);}
            return result;
        };
        // Loading a narrative can restore memory immediately without waiting for
        // the next generation; DB remains the source of truth if the file is absent.
        const clear=DBService.clearStore;
        DBService.clearStore=async function(store){const ok=await clear.call(this,store);if(ok&&store==='narratives'){await Promise.all([...StoryMemory.writes.values()]);StoryMemory.cache.clear();StoryMemory.persistedFingerprint.clear();StoryMemory.archiveCache.clear();StoryMemory.historyPage=null;StoryMemory.owners.clear();StoryMemory.stories.clear();try{await StoryMemory.native('storyMemoryClear',{});}catch(e){StoryMemory.warn(e);}}return ok;};
        const choices=ReaderFlow.choicePrompt;
        ReaderFlow.choicePrompt=function(state,last){
            // Preserve edited templates and the existing remote-provider path.
            // Custom template detection is the same one used by the original CYOA prompt.
            const custom=typeof GenerationOptions.custom==='function'&&GenerationOptions.custom(state,'prompt_response_options_gen',{});
            if(state.apiProvider==='koboldcpp'&&!custom)return StoryMemory.compactChoicePrompt(state,last);
            const original=choices.call(this,state,last), player=StoryMemory.activePlayer(state);
            const recent=StoryMemory.messages(state.chat_history).filter(m=>StoryMemory.isPlayer(m,player)).slice(-4).map(m=>StoryMemory.clip(m.content,220));
            const max=state.apiProvider==='koboldcpp'?Math.max(350,Math.min(3500,StoryMemory.budget(state,192)-720)):3500;
            const instruction='\nOutput ONLY four numbered short actions or spoken lines (6–14 words each). No labels, Markdown, explanations, intent, or outcomes. Do not repeat completed actions: '+StoryMemory.clip(recent.join(' | '),Math.floor(max*.14))+'\nFour actions:';
            const latest='\nLatest scene ending (use this, not the opening):\n'+StoryMemory.sceneTail(last?.content||'',Math.floor(max*.44));
            const pinned=typeof state.reader_pins==='string'&&state.reader_pins.trim()?'\nPinned plot facts: '+StoryMemory.excerpt(state.reader_pins,Math.floor(max*.12),last?.content||''):'';
            const head=StoryMemory.clip(original,Math.max(100,max-latest.length-instruction.length-pinned.length));
            return head+pinned+latest+instruction;
        };
    },
    exportActive(){
        const s=StateManager.getState();
        if(!s?.narrativeId){UIManager.showNotification('Open a story first.');return;}
        const record=this.snapshot(String(s.narrativeId),s.chat_history,this.activePlayer(s),{...s,storyId:s.id||s.storyId});
        const a=document.createElement('a');a.download='story_memory.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    }
};
