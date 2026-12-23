/* EllipsisLM Android mobile edition. Deliberately keeps all imported lore in storage;
 * the fast context is a non-destructive selection for one inference call. */
const MobileEdition = {
    profiles: { fast: { tokens: 256, chars: 8000, history: 3200 }, balanced: { tokens: 512, chars: 10500, history: 4600 } },
    profile() { return StateManager.data.globalSettings.mobilePerformance || 'fast'; },
    isFast(state) { return state?.apiProvider === 'koboldcpp' && this.profile() !== 'full'; },
    setProfile(value) {
        if (!['fast','balanced','full'].includes(value)) return;
        StateManager.data.globalSettings.mobilePerformance = value;
        StateManager.saveGlobalSettings();
        UIManager.showNotification(value === 'full' ? 'Full story agents restored.' : 'Mobile reading mode enabled.');
    },
    limits(state) {
        const profile = this.profiles[this.profile()] || this.profiles.fast;
        const ctx = Math.max(1024, Math.min(16384, Number(state.koboldcpp_context_size) || 4096));
        const tokens = Math.min(profile.tokens, Math.max(128, Math.floor(ctx/4)), Number(state.koboldcpp_max_tokens)||profile.tokens);
        return {...profile, tokens, chars:Math.min(profile.chars, Math.max(1200,(ctx-tokens-192)*3))};
    },
    chooseSpeaker(pool, history) {
        if (!pool.length) return null;
        const last = [...(history || [])].reverse().find(m => m && m.type === 'chat' && !m.isHidden);
        const text = String(last?.content || '').toLocaleLowerCase();
        const mentioned = pool.find(c => c.name && c.name.length > 2 && text.includes(c.name.toLocaleLowerCase()));
        return (mentioned || pool.find(c => c.is_narrator) || pool.find(c=>c.id!==last?.character_id) || pool[0]).id;
    },
    // Bounded context; model instructions, relevant lore, recent turns and the next
    // response instruction take precedence. No files, histories, or settings are deleted.
    compactPrompt(c, replacer, state) {
        const l=this.limits(state), clean=x=>String(x??''), cut=(x,n)=>clean(x).slice(0,Math.max(0,n));
        const recent=(c.history||[]).filter(m=>m&&!m.isHidden).slice(-12);
        const query=recent.slice(-4).map(m=>clean(m.content)).join(' ').toLowerCase();
        const dynamic=(state.dynamic_entries||[]).filter(e=>e&&String(e.triggers||'').split(',').some(t=>t.trim()&&query.includes(t.trim().toLowerCase()))).map(e=>({title:e.title,content:e.content_fields?.[e.current_index||0]||e.content}));
        const available=[...(state.static_entries||[]),...dynamic].filter(e=>e&&e.content).map((e,i)=>{
            const title=clean(e.title), content=clean(e.content);
            const words=title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>=4);
            const score=(/scenario|overview|premise|world|backstory/i.test(title)?3:0)+words.filter(w=>query.includes(w)).length*5;
            return {title,content,score,i};
        }).sort((a,b)=>b.score-a.score||a.i-b.i);
        const instruction=clean(c.customInstruction)||('Write the next response for '+c.charToAct.name+'. Stay in character.'+(c.isForUser?' Write only for the selected player.':' Do not write actions or dialogue for the player.'))+ (c.event_master_prompt?'\n'+c.event_master_prompt:'')+(c.isDirectMessage?'\nRespond as a brief private message.':'');
        const anchor='\n\n## NEXT RESPONSE\n'+cut(instruction,Math.min(1100,Math.floor(l.chars*.15)))+'\n'+(state.responseLength==='long'||state.responseLength==='novel'?'Use the available space for immersive prose.':'Write a concise, engaging continuation.')+'\n'+c.charToAct.name+':';
        const historyBudget=Math.min(l.history,Math.floor(l.chars*.43));
        let history='';
        for(let i=recent.length-1;i>=0;i--){
            const m=recent[i], who=ReactiveStore.getCharacter(m.character_id)?.name||(m.type==='chat'?'Character':'World note');
            const line='\n'+who+': '+clean(replacer(UTILITY.stripThinking(m.content||'')))+'\n';
            if(history.length+line.length>historyBudget){
                if(!history) history='\n'+who+': …'+line.slice(-Math.max(0,historyBudget-who.length-6));
                break;
            }
            history=line+history;
        }
        let p='## ROLE\n'+cut(c.system_prompt||'You are a storyteller.',Math.floor(l.chars*.18));
        p+='\n\n## CAST\n'+cut(c.characters,Math.floor(l.chars*.19));
        if(c.location_context) p+='\n\n## LOCATION\n'+cut(c.location_context,Math.floor(l.chars*.07));
        if(c.stats_context) p+='\n\n## STATS\n'+cut(c.stats_context,Math.floor(l.chars*.05));
        let remaining=Math.max(0,l.chars-p.length-history.length-anchor.length-100);
        let lore='';
        for(const e of available){
            const prefix='\n'+e.title+': ';
            const allowance=Math.min(900,remaining-lore.length-prefix.length);
            if(allowance<80) break;
            lore+=prefix+cut(replacer(cut(e.content,allowance*2)),allowance);
        }
        if(lore) p+='\n\n## WORLD LORE'+lore;
        if(!lore && c.static_entries) p+='\n\n## WORLD LORE\n'+cut(c.static_entries,remaining);
        p+='\n\n## RECENT STORY\n'+history+anchor;
        const images=[];recent.forEach((m,index)=>{if(m.images?.length)images.push({index,imageIds:m.images});});
        return {text:p,images};
    },
    preview(targetMessageIndex) {
        let buffer='', last=0;
        return token => {
            buffer+=token;
            const now=Date.now(); if(now-last<90)return; last=now;
            const el=targetMessageIndex===null?document.querySelector('#typing-indicator .typing-bubble-pulse p'):document.getElementById('message-content-'+targetMessageIndex);
            if(el){const safe=UTILITY.stripThinking(buffer);el.textContent=safe;el.style.whiteSpace='pre-wrap';el.classList.remove('italic');const bubble=el.closest('.typing-bubble-pulse');if(bubble)bubble.style.animation='none';}
        };
    },
    esc(v) { return String(v ?? '').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x])); },
    imageUrl(v) { try { const u=new URL(String(v));return u.protocol==='https:'&&!u.username&&!u.password?u.href:''; } catch{return '';} },
    // Original, compact offline stories: no server, login, API credits or generative setup.
    picks: [
      {id:'emberglass',name:'The Emberglass Archive',genre:'Fantasy · Mystery',tagline:'A library that preserves memories in glass has lost one impossible memory.',character:'Archivist Mira',personality:'Observant, dry-witted, brave but cautious. She protects knowledge rather than authority.',description:'Mira is an apprentice archivist in a mountain city. Amber glass records memories; hers has begun showing a future she cannot explain.',scenario:'In Valen, the Emberglass Archive opens only at dusk. Find a missing memory before the eclipse. The glass never lies, but it can omit context.',first_mes:'Mira lifts a lantern to the sealed vault. "You heard it too, then? A bell beneath a library built on solid rock. Someone has removed the memory of an entire night." She holds out a warm shard of glass. "Look. Tell me what you see."',lore:[['Valen','Mountain city with seven lantern towers. Travellers enter through the eastern gate.'],['Emberglass','Amber memory glass stores an event as a sensory impression. It cannot predict the future unless a memory has been displaced.'],['Eclipse','When the moon hides the sun, the archive resets its protective wards. The vault opens for one hour.']],alts:['A shard of amber glass arrives at your door wrapped in a map. Mira waits outside, looking over her shoulder. "We need to talk."']},
      {id:'tide',name:'The Last Tide Observatory',genre:'Coastal · Adventure',tagline:'A storm brings a distress signal from an observatory that vanished decades ago.',character:'Captain Leena',personality:'Practical, compassionate, blunt, quick to improvise; she never abandons a crewmate.',description:'Leena skippers a small research vessel in a fogbound archipelago. She is fascinated by unexplained ocean currents.',scenario:'At the harbour of Nacre, a weather beacon transmits a call from the sunken Tide Observatory. Investigate with Leena before the next tide obscures the entrance.',first_mes:'Rain rattles the wheelhouse windows. Leena taps the old radio. "That call sign belongs to a station that sank thirty years ago." The speaker crackles again with a set of coordinates. "The tide turns at midnight. Are you coming?"',lore:[['Nacre','A fishing harbour where traders and researchers shelter from storms.'],['Tide Observatory','A marine research station lost in a landslide. Its instruments measured anomalous currents.'],['Lantern Reef','A chain of limestone islets with dangerous currents at high tide.']],alts:['A sealed bottle washes ashore beside your boots. Inside is a current chart dated tomorrow. Captain Leena arrives with a grin. "Well, that is new."']},
      {id:'station',name:'Signal at Perihelion',genre:'Science fiction · Exploration',tagline:'An abandoned orbital habitat wakes up with one living voice on its radio.',character:'Engineer Ren',personality:'Resourceful, patient, analytical, quietly funny. Ren respects the player’s choices and checks assumptions.',description:'Ren maintains a salvage shuttle in a system of abandoned habitats. They prefer practical repair plans to heroic gestures.',scenario:'The shuttle docks at Perihelion Station. There is oxygen in one module, no registered crew, and an intermittent voice demanding help. Investigate safely with Ren.',first_mes:'The docking ring locks into place. Ren studies the console. "Power is coming from somewhere inside, but the station manifest says zero occupants." A voice breaks through the static: Please do not disconnect. Ren looks at you. "Your call. We can establish contact or inspect the airlock."',lore:[['Perihelion Station','A research habitat orbiting a red dwarf. Only the central module shows life support.'],['Salvage Shuttle','A small craft with repair tools, suits, radio, and four hours of reserve power.'],['Voice','The unregistered transmission repeats only when the station receives external power.']],alts:['Ren catches a repeating pulse on the emergency channel while your shuttle coasts past the dark station. "Someone is still out there."']},
      {id:'garden',name:'The Moonlit Greenhouse',genre:'Cozy · Magical realism',tagline:'A closed greenhouse blooms at midnight, and every flower carries a forgotten wish.',character:'Caretaker Ivo',personality:'Kind, curious, reflective and gentle, with a fondness for tea and plant lore.',description:'Ivo tends a forgotten glasshouse beneath the city. They notice small details and believe in giving people meaningful choices.',scenario:'Discover the greenhouse and the origin of its wish-flowers. The tone is quiet, curious and hopeful; the player decides what wishes to investigate.',first_mes:'The greenhouse door opens with a tiny silver chime. Warmth rolls over you, smelling of rain and mint. Ivo sets down a watering can. "Welcome. The jasmine has been asking for someone all evening. Would you like some tea before we find out why?"',lore:[['Greenhouse','A small Victorian-style glass building open to visitors only after sunset.'],['Wish-flowers','Each unusual flower holds the echo of a person’s unspoken wish. Listening is possible; changing the past is not.'],['Caretaker','Ivo protects the flowers and never reveals another person’s wish without consent.']],alts:['You find a silver key on the station platform, tied to a sprig of lavender. A note reads: Greenhouse, after dusk. Ivo is waiting.']}
    ],
    offlineResults(query='',sort='relevance') {
        const q=query.toLowerCase().trim();
        const out=this.picks.filter(p=>!q||[p.name,p.genre,p.tagline,p.description].join(' ').toLowerCase().includes(q)).map(p=>({...p,source:'local',avatarUrl:''}));
        if(sort==='name')out.sort((a,b)=>a.name.localeCompare(b.name));return out;
    },
    localCard(p) {
        return {name:p.character,description:p.description,personality:p.personality,system_prompt:'Continue the interactive story as '+p.character+'. Respect the premise and player choices. Advance the scene naturally; never control the player.',post_history_instructions:'Keep continuity with the provided lore; ask a question or provide a natural opening for the player.',scenario:p.scenario,first_mes:p.first_mes,alternate_greetings:p.alts,creator_notes:'Original offline story pack: '+p.name,tags:p.genre.split(' · '),character_book:{entries:p.lore.map(([title,content])=>({name:title,keys:[title],content,constant:true,enabled:true}))}};
    },
    // Normalize known card formats without running an AI or inventing missing source data.
    fromV2(raw, title) {
        const d=raw?.data||raw;
        if(!d||typeof d!=='object')throw new Error('Invalid character card.');
        const string=x=>typeof x==='string'?x:'';
        const desc=[string(d.description||d.persona),string(d.personality)].filter((x,i,a)=>x&&a.indexOf(x)===i).join('\n\n');
        const instructions=[string(d.system_prompt),string(d.post_history_instructions)].filter(Boolean).join('\n\n');
        const entries=Array.isArray(d.character_book?.entries)?d.character_book.entries:[];
        const enabled=entries.filter(e=>e&&e.enabled!==false&&e.disable!==true&&typeof e.content==='string');
        const lore=enabled.map(e=>({...e,keys:Array.isArray(e.keys)?e.keys.map(String):[String(e.name||e.title||'Lore')]}));
        const normalized={name:string(d.name)||title||'Imported Character',description:desc,system_prompt:instructions,scenario:string(d.scenario||d.world_lore||d.context),first_mes:string(d.first_mes||d.first_message||d.greeting),mes_example:string(d.mes_example||d.example_dialogs),alternate_greetings:Array.isArray(d.alternate_greetings)?d.alternate_greetings.filter(x=>typeof x==='string'&&x.trim()):[],tags:Array.isArray(d.tags)?d.tags.map(String):[],character_book:{entries:lore.filter(e=>!e.constant&&e.keys.length)}};
        if(!normalized.first_mes&&!normalized.scenario&&!normalized.description)throw new Error('The provider did not return usable story content.');
        const story=ImportExportService._convertV2toEllipsis(normalized);
        if(title)story.name=title;
        story.creator_notes=string(d.creator_notes)||story.creator_notes||'';
        const constant=lore.filter(e=>e.constant||!e.keys?.length).map(e=>({id:UTILITY.uuid(),title:string(e.name||e.title)||e.keys.join(', ')||'Lore',content:e.content,is_immutable:true}));
        story.static_entries=constant;
        for(const sc of story.scenarios||[])sc.static_entries=[...(sc.static_entries||[]),...constant];
        for(const n of story.narratives||[])if(n.state){n.state.static_entries=[...(n.state.static_entries||[]),...constant];n.state.dynamic_entries=JSON.parse(JSON.stringify(story.dynamic_entries||[]));}
        return story;
    },
    prepareStory(story) {
        if(!story||!Array.isArray(story.characters)||!story.characters.length)throw new Error('No characters in story.');
        const user=story.characters.find(c=>c.is_user), active=story.characters.filter(c=>c.is_active!==false).map(c=>c.id);
        for(const c of story.characters){if(!c.description&&typeof c.persona==='string')c.description=c.persona;}
        for(const sc of story.scenarios||[]){
            sc.message=sc.message||sc.initial_message||'The story begins.';
            sc.active_character_ids=sc.active_character_ids||sc.characters||active;
            sc.user_character_id=sc.user_character_id||user?.id||null;
            const items=[...(sc.static_entries||[]),...(story.static_entries||[])];
            if(sc.world_lore||sc.scenario_knowledge)items.push({id:UTILITY.uuid(),title:'Scenario Context',content:sc.world_lore||sc.scenario_knowledge,is_immutable:true});
            const seen=new Set();sc.static_entries=items.filter(e=>e&&e.content&&!seen.has(e.content)&&seen.add(e.content));
            if(!sc.dynamic_entries)sc.dynamic_entries=JSON.parse(JSON.stringify(story.dynamic_entries||[]));
            if(sc.system_prompt_additions){for(const c of story.characters.filter(c=>!c.is_user))if(!(c.model_instructions||'').includes(sc.system_prompt_additions))c.model_instructions=[c.model_instructions,sc.system_prompt_additions].filter(Boolean).join('\n\n');}
        }
        return story;
    },
    cache:new Map(),
    cardCache:new Map(),
    async json(url) {
        const cached=this.cardCache.get(url);
        if(cached&&Date.now()-cached.at<300000)return cached.data;
        let data;
        // The native bridge is read-only and restricted to specific public hub API paths.
        if(window.EllipsisNative){
            try { data=JSON.parse(await AndroidFree.call('hubGet',{url})); }
            catch(e){const res=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!res.ok)throw new Error('Hub HTTP '+res.status);data=await res.json();}
        } else {const res=await fetch(url,{signal:AbortSignal.timeout(15000)});if(!res.ok)throw new Error('Hub HTTP '+res.status);data=await res.json();}
        if(this.cardCache.size>=24)this.cardCache.delete(this.cardCache.keys().next().value);
        this.cardCache.set(url,{at:Date.now(),data});return data;
    },
    async chubStory(char) {
        if(char.fullPath){
            try {
                const url='https://api.chub.ai/api/characters/'+String(char.fullPath).split('/').map(encodeURIComponent).join('/')+'?full=true';
                const data=await this.json(url);
                const raw=data?.node?.definition||data?.character?.definition||data?.character||data?.node;
                const d=raw?.data||raw;
                if(d && (d.first_mes||d.first_message||d.scenario) && (d.description||d.personality||d.persona)){
                    return this.fromV2({...d,name:d.name||char.name,first_mes:d.first_mes||d.first_message},char.name);
                }
            }catch(e){console.warn('Quick import JSON fallback:',e.message);}
        }
        if(!char.maxResUrl)throw new Error('The hub did not provide a complete story card. Import the original JSON or PNG file instead.');
        const url=this.imageUrl(char.maxResUrl);if(!url)throw new Error('Invalid card URL.');
        const res=await fetch(url,{signal:AbortSignal.timeout(20000)});
        if(!res.ok)throw new Error('Card download failed: '+res.status);
        const blob=await res.blob();if(blob.size>12*1024*1024)throw new Error('Card too large; download and import it as a file.');
        const result=await ImportExportService.parseUploadedFile(new File([blob],'card.png',{type:'image/png'}),true);if(!result.story)throw new Error('Unable to read the card.');return result.story;
    }
};
