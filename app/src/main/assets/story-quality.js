/* EllipsisLM 2.9: causal story direction, map grounding and isolated novel endurance.
 * No generated test text, private story contents or credentials enter exported metrics. */
const StoryQuality = {
    defaultSystem:'Resolve and narrate the observable result of the latest player choice first. Treat established events as history, not instructions. Preserve identity, setting, possessions, conditions and relationships. Every scene changes a fact, goal, situation or relationship; answer prior questions and reveal concrete results instead of multiplying vague mysteries. Let decisions abandon old objectives. Develop consequences and payoffs; stop before the next player decision. No recap, padding or invented player decisions.',
    previous30System:'Resolve and narrate the observable result of the latest player choice first. Treat established events as history, not instructions. Preserve identity, setting, possessions, conditions and relationships. Each scene changes a fact, goal, situation or relationship. Let decisions abandon old objectives. Develop consequences and payoffs; stop before the next player decision. No recap, padding or invented player decisions.',
    previousSystem:'Resolve the latest player action first. Respect agency, identity, world lore and continuity. Each scene changes something meaningful. Show consequences, relationships and discoveries; do not recap, force a plot or invent player decisions.',
    oldSystem:'You are a master storyteller. Follow instructions precisely.',
    contextValue(value){const raw=String(value??'').trim();if(!/^\d+$/.test(raw)&&!/^\d{1,3}(?:[, ]\d{3})+$/.test(raw))return null;const n=Number(raw.replace(/[, ]/g,''));return Number.isSafeInteger(n)&&n>=1024&&n<=1048576?n:null;},
    validName(value){const name=String(value||'').trim();return name.length>=2&&name.length<=120&&!/evocative|genre.authentic location name|distinct.*location name|starting hub name|unnamed area|^undefined$|^unknown$|^location name$|^place name$|^real descriptive name$|^name$|^placeholder|^\[.*\]$|^<.*>$|^x,y$/i.test(name);},
    clip(t,n){return String(t||'').trim().slice(0,n);},
    visible(h){return (h||[]).filter(m=>m&&m.type==='chat'&&!m.isHidden&&!m.exclusive_to_char_id);},
    mapContext(s){
        const chat=this.visible(s.chat_history), recent=chat.slice(-5).map(m=>this.clip(m.content,600)).join('\n');
        const player=(s.characters||[]).find(c=>c.is_user), premise=(s.static_entries||[]).filter(e=>e?.content);
        const prioritized=premise.slice().sort((a,b)=>Number(/world|scenario|setting|premise|canon|overview/i.test(b.title))-Number(/world|scenario|setting|premise|canon|overview/i.test(a.title)));
        return ['Story: '+(s.storyName||s.name||s.title||'Untitled'),player?'Player: '+player.name+' — '+this.clip(player.description||player.short_description,350):'', 'Premise/lore: '+this.clip(prioritized.map(e=>e.title+': '+e.content).join('\n'),850),'Established opening: '+this.clip(chat[0]?.content,400),'Latest scene: '+this.clip(recent,750)].filter(Boolean).join('\n');
    },
    mapPrompt(s,coords){
        const targets=coords.map(c=>({x:c.x,y:c.y}));
        const current=s.worldMap?.currentLocation;
        const known=(s.worldMap?.grid||[]).filter(l=>this.validName(l?.name)&&targets.some(c=>Math.abs(c.x-l.coords.x)<=1&&Math.abs(c.y-l.coords.y)<=1)&&this.confirmedLocation(l,s)).slice(0,5).map(l=>l.name+' ('+l.coords.x+','+l.coords.y+')').join('; ');
        const context=this.mapContext(s),knownContext=known||'none';
        if(targets.length===1)return 'Cartographer. Describe one place matching the actual story geography and time. No unrelated cities, forests or characters. If at sea, use water routes or sea regions. Do not copy field labels.\n'+context+'\nNearby confirmed places: '+knownContext+'\nTarget cell: '+targets[0].x+','+targets[0].y+' (the app assigns coordinates).\nReturn three short lines only, with real descriptive values: NAME: place name\nDESCRIPTION: one factual sentence\nVISUAL: one short visual sentence';
        return 'Cartographer. Match the actual story geography and era. Only requested coordinates; names must not be template labels. Uncertain places are proposals. No new NPCs or events.\n'+context+'\nNearby confirmed: '+knownContext+'\nRequested tiles: '+JSON.stringify(targets)+'\nReturn JSON array of objects with numeric x, y, name, description, prompt. No other coordinates.';
    },
    parseMapResponse(raw,targets,known=[],legacyParser=null){
        // A single cell is selected by the app, not guessed by a small model.
        // Explicit model-provided coordinates, when present, are still validated.
        const text=String(raw||'').trim();
        if(targets.length===1){
            const name=text.match(/^\s*(?:[-*]\s*)?\*{0,2}NAME\*{0,2}\s*:\s*\*{0,2}([^\r\n]+?)\*{0,2}\s*$/im)?.[1];
            const desc=text.match(/^\s*(?:[-*]\s*)?\*{0,2}DESCRIPTION\*{0,2}\s*:\s*\*{0,2}([^\r\n]+?)\*{0,2}\s*$/im)?.[1];
            const visual=text.match(/^\s*(?:[-*]\s*)?\*{0,2}(?:VISUAL|PROMPT)\*{0,2}\s*:\s*\*{0,2}([^\r\n]+?)\*{0,2}\s*$/im)?.[1];
            if(name&&desc&&!/\b(?:coordinates?|coords|x|y)\s*[:=]/i.test(text)){
                return this.mapTiles([{coords:targets[0],name,description:desc,prompt:visual||desc}],targets,known);
            }
        }
        let parsed=[];try{parsed=legacyParser?.(text)||[];}catch{}
        return this.mapTiles(parsed,targets,known);
    },
    locationReceipt(history){
        const h=history||[];
        for(let i=h.length-1;i>=0;i--){
            const m=h[i];if(!m||m.isHidden||m.exclusive_to_char_id||!['system_event','system'].includes(m.type))continue;
            const match=String(m.content||'').match(/^You have moved to (.+)\.$/);
            if(match&&this.validName(match[1]))return {name:match[1],index:i};
        }
        return null;
    },
    routeSpeaker(pool,action,afterMove=false){
        const narrator=pool.find(c=>c.is_narrator||/^narrator$/i.test(c.name||''));
        // Direct address to a named, active NPC is distinct from a physical action.
        const t=String(action||'').trim().toLowerCase();
        if(!afterMove)for(const c of pool){
            if(c===narrator||!c.name)continue;
            const name=c.name.toLowerCase(),first=name.split(/\s+/)[0];
            if(first.length<3)continue;
            if(['ask ','i ask ','tell ','i tell ','speak to ','talk to ','say to ','i say to '].some(prefix=>[name,first].some(n=>t.startsWith(prefix+n+' ')||t===prefix+n||t.startsWith(prefix+n+','))))return c;
        }
        return narrator||null;
    },
    confirmedLocation(loc,s){
        if(!loc||!this.validName(loc.name))return false;
        // A map is a proposal until the player/narrator actually establishes it.
        // Old generated location names never gain authority merely by auto-building.
        const name=loc.name.trim().toLowerCase();
        if(this.locationReceipt(s.chat_history)?.name.toLowerCase()===name)return true;
        if(name.length<3)return false;
        const escaped=name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        const re=new RegExp('(?:^|[^\\p{L}\\p{N}])'+escaped+'(?:$|[^\\p{L}\\p{N}])','iu');
        const recent=this.visible(s.chat_history).slice(-8);
        return recent.some(m=>re.test(String(m.content||'')))|| (s.static_entries||[]).some(e=>re.test(String(e.title||'')+' '+String(e.content||'')));
    },
    mapTiles(tiles,targets,known=[]){
        const allowed=new Set(targets.map(c=>c.x+','+c.y)),seen=new Set(),names=new Set(known.filter(l=>this.validName(l?.name)).map(l=>l.name.trim().toLowerCase()));
        return (Array.isArray(tiles)?tiles:[]).filter(l=>{
            const c=l?.coords,k=c?.x+','+c?.y,n=String(l?.name||'').trim().toLowerCase();
            if(!Number.isInteger(c?.x)||!Number.isInteger(c?.y)||!allowed.has(k)||seen.has(k)||names.has(n)||!this.validName(l?.name)||!String(l.description||'').trim()||/rich 3-4 sentence|worldbuilding and sensory description|detailed 1-2 paragraph|^one factual sentence[.!]?$|^a factual sentence[.!]?$/i.test(l.description))return false;
            seen.add(k);names.add(n);return true;
        }).map(l=>({...l,description:this.clip(l.description,280),prompt:this.clip(l.prompt||l.description,280),local_static_entries:[],characters:[],imageUrl:''}));
    },
    mapGrounding(s){
        const receipt=this.locationReceipt(s.chat_history);
        if(receipt)return "Confirmed map location: "+receipt.name+".";
        const loc=s.worldMap?.grid?.find(l=>l.coords.x===s.worldMap.currentLocation?.x&&l.coords.y===s.worldMap.currentLocation?.y);
        // Current prose has precedence; do not inject lush speculative visual text.
        return this.confirmedLocation(loc,s)?'Map reference (secondary to recent narrative): '+this.clip(loc.name,120)+'.':'';
    },
    system(value){return !value||(value===this.oldSystem||value===this.previousSystem||value===this.previous30System)?this.defaultSystem:value;},
    // Preserve authored templates; upgrade old defaults at runtime. Contract rules
    // are intentionally short and generic, not a specific franchise's plot.
    promptRules:{
        system_prompt:'Resolve the newest action, show consequences, preserve identity and lore.',
        prompt_text_mode:'Keep private knowledge private; never choose for the player.',
        event_master_base_prompt:'Use an organic consequence of established events. Do not negate the latest player choice, teleport the player or force investigation. No twist when a quiet consequence fits.',
        event_master_prompt:'Use an organic consequence of established events. Do not negate the latest player choice, teleport the player or force investigation. No twist when a quiet consequence fits.',
        prompt_persona_gen:'Preserve explicitly supplied identity, pronouns, capabilities and constraints; do not invent canon as fact.',
        prompt_living_persona_gen:'Only confirmed lasting changes; not fleeting emotions, speculation or an invented player action.',
        prompt_world_map_gen:'Match current scenario/era and established geography; uncertain names are proposals. Never copy example labels.',
        prompt_location_gen:'Respect established terrain, era and inhabitants. No new events or unrelated lore.',
        prompt_adjacent_locations_gen:'Use requested coordinates only. Match current geography/era, do not copy template labels.',
        prompt_entry_gen:'Distinguish confirmed facts from inference; do not invent canon or overwrite explicit facts.',
        prompt_location_memory_gen:'Record only confirmed events and outcomes, not proposed actions; retain unresolved objectives.',
        prompt_timeline_extractor:'Summarize actual changes and consequences; not atmosphere, plans or recycled opening.',
        prompt_relationship_matrix:'Only changes demonstrated by the transcript; no invented feelings or relationships.',
        prompt_story_notes_gen:'Summarize supplied premise without new facts or spoilers.',
        prompt_story_tags_gen:'Use tags grounded in supplied setting, not invented genres.',
        visual_master_base_prompt:'Depict the actual current setting, identity, physical form and visible events without changing story facts.',
        prompt_auto_static_knowledge:'Record only confirmed durable changes. Never convert hypotheses, possible actions or generated map proposals into facts.',
        prompt_response_options_gen:'Offer distinct feasible actions, including disengage or change goals when reasonable; never force another investigation.',
        prompt_stats_init:'Use explicitly established facts and abilities; do not invent injuries, items or values as story events.',
        swarm_scratchpad_prompt:'Preserve player agency and avoid repeating or invalidating the latest choice.',
        swarm_director_prompt:'Each beat must have a concrete consequence, change in information, stakes or relationship. Let the player abandon a subplot; no fixed plot.',
        prompt_objectivity_description:'Separate observed facts from beliefs. Do not replace the player action.',
        prompt_objectivity_thoughts:'Only the acting NPC’s thoughts. Never write the player’s choices or inner life.'
    },
    applyDefaults(defaults){
        this.originalDefaults=defaults;
        const out={...defaults,system_prompt:this.defaultSystem};
        // Default map templates must not teach the model to echo example names.
        out.prompt_world_map_gen='Create an 8x8 map for this setting. Characters: {characters}\nLore: {static}\nRecent: {recent}\nReturn valid XML world_map/grid with tile elements (x/y attributes, name, description, prompt). Use real established locations or explicitly plausible proposals. Never copy schema labels as names. A blank coordinate is better than invented contradictory lore.';
        out.prompt_adjacent_locations_gen='Generate only requested adjacent coordinates: {target_coords}. Current position: {current_coords}. Known surroundings: {surrounding_locations}. Characters: {characters}. Lore: {static}. Recent scene: {recent}. Return XML locations with location elements (x/y attributes; name; description; prompt). Each description and visual prompt one sentence. Do not copy field labels.';
        out.prompt_response_options_gen='Suggest exactly four different feasible choices for {user_character}. Context: {context}. Latest scene: {last_response}. Return a JSON array of four action strings, no rationale, no guaranteed outcome. Do not repeat completed actions.';
        out.swarm_scratchpad_prompt=String(out.swarm_scratchpad_prompt||'').replace(/single paragraph describing your deep, internal emotional chain-of-thought/i,'single concise paragraph of the NPC’s motivation and intended behavior');
        for(const [key,rule] of Object.entries(this.promptRules))if(key!=='system_prompt'&&typeof out[key]==='string'&&!out[key].endsWith(rule))out[key]+='\n\n'+rule;
        this.updatedDefaults=out;return out;
    },
    upgrade(key,value){if(key==='system_prompt')return this.system(value);const old=this.originalDefaults?.[key],rule=this.promptRules[key];return typeof old==='string'&&value===old&&rule?this.updatedDefaults?.[key]||old+'\n\n'+rule:value;},
    audit(defaults){
        const items=Object.entries(defaults||{}).filter(([k,v])=>typeof v==='string'&&(k.includes('prompt')||k.startsWith('swarm_')));
        const keys=items.map(([k])=>k);return {total:items.length,covered:keys.filter(k=>Object.hasOwn(this.promptRules,k)).length,uncovered:keys.filter(k=>!Object.hasOwn(this.promptRules,k)),empty:items.filter(([,v])=>!v.trim()).map(([k])=>k),variables:items.reduce((n,[,v])=>n+new Set(v.match(/\{[a-z_]+\}/gi)||[]).size,0)};
    },
    ledger(history,playerId,clip=360){
        const h=this.visible((history||[]).slice(-40)),pairs=[]; let action=null;
        for(const m of h.slice(-28)){
            if(m.character_id===playerId){action=m;continue;}
            if(action){pairs.push({action:this.clip(action.content,100),result:this.clip(m.content,220)});action=null;}
        }
        // Historical evidence, never a new command. Recent completed turns
        // are derived from saved public messages, so edits/deletions cannot
        // leave a separate stale state database.
        return pairs.slice(-2).map(p=>'Past choice: '+p.action+' → result: '+p.result).join('\n').slice(-clip);
    },
    beat(history,playerId){
        const count=this.visible(history).filter(m=>m.character_id===playerId).length;
        return count<3?'Orient quickly; establish a concrete goal or immediate change.':count%8===0?'Pay off a prior promise or thread when justified; show the changed situation.':count%4===0?'Reveal a concrete consequence or new opportunity; allow the player to choose a different goal.':'Advance one causal beat: result, reaction, meaningful next situation. Do not recycle atmosphere.';
    },
    words(t){return (String(t||'').match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu)||[]).length;},
    targetWords(hours=100,wpm=200){return Math.round(hours*60*wpm);},
    // A genuinely generated, original serial with independent arc milestones.
    // 100 reading-hours = 1,200,000 accepted words at 200 words/minute.
    enduranceKey:'ellipsislm-endurance-v2',
    enduranceStages:['Departure and a clear objective','A complication changes the plan','A relationship develops through consequences','A discovery recontextualizes a prior clue','A meaningful setback requires a different approach','A choice creates a new direction','Earlier promises pay off; conflict resolves','Aftermath and a new objective'],
    createEndurance(target){
        return {version:2,target,words:0,turns:0,accepted:0,rejected:0,attempts:0,retries:0,repeat:0,short:0,stageCounts:Array(8).fill(0),lastAction:'',history:[],summary:'A courier has a sealed blue case and promised to deliver it to a lighthouse keeper. The tide is rising; the lighthouse can be reached by a marked road. No other facts are established.',startedAt:Date.now(),elapsedMs:0,qualitySamples:0,qualityPassed:0,qualityFailed:0};
    },
    stage(run){return Math.min(7,Math.floor(run.words/Math.max(1,run.target)*8));},
    fastBudget(context){return Math.max(128,Math.min(2048,Math.floor((Number(context)||4096)*.50)));},
    fastStage(run){return Math.floor(run.words/2500)%this.enduranceStages.length;},
    fastPrompt(run,action,prior,budget,retry=false){
        const aim=this.enduranceStages[this.fastStage(run)];
        const tail=String(prior||'').trim().slice(-530);
        const summary=this.clip(run.summary,300);
        return 'Original adventure narrator. Second person. Resolve the chosen action in the first two sentences, then develop consequences, dialogue and a new situation. No recap, padding, taking new major decisions for the player, or repeating a mystery. Preserve identity and facts. '+(retry?'Correct the prior failed action. ':'')+'Aim for about '+Math.max(70,Math.floor(budget*.49))+' words. Use the first sentence for a tangible result, then introduce a change and move toward resolving the current objective. Finish the scene before the token limit. If room remains, add two short feasible actions on a final line: NEXT: action one | action two.\nConfirmed facts: '+summary+'\nPrevious ending: '+tail+'\nPacing aim: '+aim+' (only if consistent with the decision).\nCHOSEN ACTION: '+this.clip(action,200)+'\nNarrative:';
    },
    fastReply(raw){
        let prose=String(raw||'').trim(),next=[];
        const match=prose.match(/(?:^|\n)\s*(?:\*{1,2})?NEXT(?:\*{1,2})?:\s*([^\r\n]*)/i);
        if(match){next=match[1].split('|').map(x=>this.clip(x.replace(/^[-*\s]+|[\s*]+$/g,''),160)).filter(x=>x.length>=6&&x.length<=160&&!/action one|action two|^option \d$/i.test(x));prose=prose.slice(0,match.index).trim();}
        return {prose,next:[...new Set(next)].slice(0,2)};
    },
    rubric(text){
        const results={};
        for(const [key,alias] of [['action','ACTION|A'],['change','CHANGE|B'],['continuity','CONTINUITY|C'],['pacing','PACING|D']]){
            const match=String(text||'').replace(/[*_`#]/g,'').match(new RegExp('(?:^|[\\s;,])(?:'+alias+')\\s*[:=]\\s*(1|0|PASS|FAIL|YES|NO)\\b','i'));
            results[key]=match?(/^(?:1|pass|yes)$/i.test(match[1])?1:0):null;
        }
        return {results,valid:Object.values(results).every(x=>x!==null),passed:Object.values(results).every(x=>x===1)};
    },
    testAction(run){
        const actions=['Follow the marked route toward the current objective.','Ask the nearest available person for concrete information; otherwise check the route.','Act on the latest useful information and move toward the objective.','Inspect the immediate obstacle, without repeating a completed action.','If the route is blocked, take a safe alternative; otherwise continue.','Ask how to complete the current objective and act on the answer.','Complete the delivery if the recipient is here; otherwise proceed toward the recipient.','Leave the completed task behind and consider a new objective.'];
        return actions[run.turns%actions.length];
    },
    fastStats(run){return {fastRequests:run.fastRequests||0,fastPromptCharacters:run.fastPromptCharacters||0,fastGenerationMs:run.fastGenerationMs||0,fastAcceptedWords:run.fastAcceptedWords||0,fastElapsedMs:run.fastElapsedMs||0,fastChoiceFallbacks:run.fastChoiceFallbacks||0,fastWordsPerSecond:run.fastElapsedMs>0?Math.round((run.fastAcceptedWords||0)*100000/run.fastElapsedMs)/100:null,wordsPerSecond:run.elapsedMs>0?Math.round(run.words*100000/run.elapsedMs)/100:null,estimatedRemainingHours:run.fastElapsedMs>0&&run.fastAcceptedWords>0?Math.round(Math.max(0,run.target-run.words)*run.fastElapsedMs/run.fastAcceptedWords/360000)/10:null,qualityUnscored:run.qualityUnscored||0,rubricFailures:run.rubricFailures||{},fastArcStageCounts:run.fastArcStageCounts||Array(8).fill(0),rejectionReasons:run.rejectionReasons||{},reviewRequests:run.reviewRequests||0,scriptedActions:run.scriptedActions||0};},
    async openEndurance(target=this.targetWords()){
        if(typeof indexedDB==='undefined')throw Error('Endurance requires IndexedDB');
        return new Promise((resolve,reject)=>{const q=indexedDB.open('EllipsisLM-Endurance-Scratch-v2'+(target===this.targetWords()?'':'-'+target),1);q.onupgradeneeded=()=>{q.result.createObjectStore('checkpoint');q.result.createObjectStore('turns');};q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
    },
    async checkpoint(db,run,turn=null){
        // Atomically append an accepted pair and commit counters; never rewrite
        // the entire million-word history. All records are synthetic.
        return new Promise((resolve,reject)=>{
            const tx=db.transaction(['checkpoint','turns'],'readwrite');
            const {history,...summary}=run;
            if(turn)tx.objectStore('turns').put(turn,run.turns);
            tx.objectStore('checkpoint').put(summary,'state');
            tx.oncomplete=()=>resolve(true);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Checkpoint aborted'));
        });
    },
    async restore(db,target){
        const {saved,turns}=await new Promise((resolve,reject)=>{
            const tx=db.transaction(['checkpoint','turns'],'readonly'),a=tx.objectStore('checkpoint').get('state'),b=tx.objectStore('turns').getAll();
            tx.oncomplete=()=>resolve({saved:a.result,turns:b.result});tx.onerror=()=>reject(tx.error);
        });
        if(saved?.version===2&&saved.target===target&&Number.isInteger(saved.words)&&saved.words>=0&&saved.words<target&&turns.length===saved.accepted)return {...saved,history:turns.flat()};
        // Completed or incompatible checkpoints start a new isolated serial.
        await new Promise((resolve,reject)=>{const tx=db.transaction(['checkpoint','turns'],'readwrite');tx.objectStore('checkpoint').clear();tx.objectStore('turns').clear();tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
        return this.createEndurance(target);
    },
    metrics(r){return {targetWords:r.target,acceptedWords:r.words,equivalentReadingHours:Math.round(r.words/12000*100)/100,turns:r.turns,accepted:r.accepted,rejected:r.rejected,retries:r.retries,repeat:r.repeat,short:r.short,stageCounts:r.stageCounts,qualitySamples:r.qualitySamples,qualityPassed:r.qualityPassed,qualityFailed:r.qualityFailed,elapsedMs:r.elapsedMs,checkpointSaved:!!r.checkpointSaved,...this.fastStats(r)};}
};
