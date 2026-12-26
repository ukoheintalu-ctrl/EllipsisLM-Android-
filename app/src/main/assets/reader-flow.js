/* EllipsisLM mobile narrative flow: turn completion and opt-in choice-of-action.
 * The current player action remains editable; all inference uses the configured provider. */
const ReaderFlow = {
    choiceJob:null, choiceState:null, choiceCache:new Map(), nonce:0,
    storyBudget(state, opening=false){
        const ctx=(typeof MobileAgents!=='undefined'&&typeof MobileAgents.contextLimit==='function'?MobileAgents.contextLimit(state):Math.max(1024,Math.min(16384,Number(state?.koboldcpp_context_size)||4096)));
        const configured=Math.max(64,Number(StateManager.data.globalSettings.readerMaxTokens)||768);
        const length=state?.responseLength||'normal', profile=MobileEdition.profile();
        const fast={short:192,medium:384,normal:384,long:512,novel:768};
        const balanced={short:256,medium:512,normal:512,long:768,novel:1024};
        const full={short:256,medium:512,normal:configured,long:1024,novel:1536};
        const target=opening?Math.min(256,full[length]||256):((profile==='full'?full:profile==='balanced'?balanced:fast)[length]||384);
        return Math.max(64,Math.min(target,configured,Math.floor(ctx*.28)));
    },
    enabled(){return StateManager.data.globalSettings.finishStorySentences!==false;},
    setMax(value){const n=Number(value);if(![256,384,512,768,1024,1536].includes(n))return;StateManager.data.globalSettings.readerMaxTokens=n;StateManager.saveGlobalSettings();},
    setFinish(value){StateManager.data.globalSettings.finishStorySentences=!!value;StateManager.saveGlobalSettings();},
    splitStatus(text){
        const t=String(text||'').trim();
        const suffix=t.match(/(?:\s*\[STATE:[^\]\r\n]*\])+\s*$/i);
        return suffix?{prose:t.slice(0,suffix.index).trim(),status:suffix[0].trim()}:{prose:t,status:''};
    },
    complete(text){
        const t=this.splitStatus(text).prose;
        if(!t||t.lastIndexOf("“")>t.lastIndexOf("”")||(t.match(/"/g)||[]).length%2===1)return false;
        // Sentence punctuation followed by optional closing dialogue/Markdown marks.
        return !/(?:…|\.{3})[”’"'»\])}*_~`]*\s*$/u.test(t) && /[.!?][”’"'»\])}*_~`]*\s*$/u.test(t) && !/\b(?:Mr|Mrs|Ms|Dr|Prof|St|vs|e\.g|i\.e)\.[”’"'»\])}*_~`]*$/i.test(t);
    },
    completePrefix(text){
        const t=String(text||'').trim();
        let end=0;
        for(const m of t.matchAll(/[.!?…]+[”’"'»\])}*_~`]*(?=\s|$)/gu)){
            const i=m.index+m[0].length;
            const prev=t.slice(Math.max(0,i-15),i);
            if(!/(?:…|\.{3})[”’"'»\])}*_~`]*$/u.test(prev)&&!/\b(?:Mr|Mrs|Ms|Dr|Prof|St|vs|e\.g|i\.e)\.[”’"'»\])}*_~`]*$/i.test(prev)&&this.complete(t.slice(0,i)))end=i;
        }
        return t.slice(0,end).trim();
    },
    guidance(prompt,state,tokens){
        let text=typeof prompt==='string'?prompt:String(prompt?.text||'');
        const words=Math.max(35,Math.floor(tokens*.62));
        const instruction='\n\n### GENERATION SETTINGS\n'+GenerationOptions.lengthRule(state)+' '+GenerationOptions.styleRule(state)+' '+(state.apiProvider==='koboldcpp'?'Writing budget: aim for about '+words+' words or fewer. ':'')+'Finish on a complete sentence with natural punctuation and a clear point for the player to act. Do not leave an unfinished sentence. Do not list action choices in the story text.\n';
        const marker='## NEXT RESPONSE';
        const pos=text.lastIndexOf(marker);
        text=pos>=0?text.slice(0,pos)+instruction+text.slice(pos):text+instruction;
        // The small-model profile uses a bounded prompt. Leave room for the larger story reply.
        if(state.apiProvider==='koboldcpp'){
            const ctx=(typeof MobileAgents!=='undefined'&&typeof MobileAgents.contextLimit==='function'?MobileAgents.contextLimit(state):Math.max(1024,Math.min(16384,Number(state.koboldcpp_context_size)||4096)));
            const budget=Math.max(1200,(ctx-tokens-192)*3);
            if(text.length>budget){const head=Math.floor(budget*.44);text=text.slice(0,head)+'\n…\n'+text.slice(-(budget-head-4));}
        }
        return typeof prompt==='string'?text:{...prompt,text};
    },
    tailPrompt(text,context=''){
        const t=String(text||'').trim();
        const prefix=this.completePrefix(t);
        const fragment=t.slice(prefix.length).trim();
        return 'Complete an interrupted original story passage. Return ONLY the words that naturally finish the unfinished last sentence. Do not repeat the preceding text, add a heading, describe your process, start a new paragraph or take actions for the player. Finish in one or two short sentences, with punctuation.\n'+(context?'Context: '+String(context).slice(-800)+'\n':'')+'Passage ending:\n'+t.slice(-1200)+'\nUnfinished tail: '+fragment.slice(-320)+'\nContinuation only:';
    },
    join(base,addition){
        let a=String(base||'').trimEnd(),b=String(addition||'').trim().replace(/^\s*(?:continuation(?: only)?|completion)\s*:\s*/i,'');
        // Models can echo the last fragment. Remove a shared prefix/tail only when it is a
        // substantive overlap, never blindly strip the first new word.
        const lower=x=>x.toLocaleLowerCase();
        if(lower(b).startsWith(lower(a))&&a.length>0)b=b.slice(a.length).trimStart();
        else{
            const prefix=this.completePrefix(a),fragment=a.slice(prefix.length).trim();
            if(fragment.length>=12&&lower(b).startsWith(lower(fragment)))b=b.slice(fragment.length).trimStart();
            else for(let n=Math.min(a.length,b.length,250);n>=12;n--){
                if(lower(a.slice(-n))===lower(b.slice(0,n))&&(/\s/.test(b[n]||' ')||/[.,!?]/.test(b[n]||''))){b=b.slice(n).trimStart();break;}
            }
        }
        if(!b)return a;
        const sep=' ';
        // Punctuation can close an incomplete word or quote without an intervening space.
        const noSpace=/^[,.!?;:’”'\])]/u.test(b)||/\s$/.test(a);
        return (a+(noSpace?'':sep)+b).trim();
    },
    async repair(text,state,signal,context='',allowTrim=true){
        const {prose:original,status}=this.splitStatus(text);
        const restore=value=>status?(value+'\n'+status).trim():value;
        if(!original||this.complete(original))return restore(original);
        let result=original;
        try{
            const raw=await APIService.callAI(this.tailPrompt(original,context),false,signal,true,{returnMeta:true,max_tokens:112,skipCharacterStops:true,readerAuxiliary:true,timeoutMs:45000});
            if(signal?.aborted)throw new DOMException('Aborted','AbortError');
            let suffix=typeof raw==='string'?raw:raw?.text||'';
            suffix=String(suffix).trim().split(/\n\s*\n/)[0].slice(0,650);
            result=this.join(original,suffix);
            const complete=this.complete(result)?result:this.completePrefix(result);
            if(complete.length>original.length && this.complete(complete))return restore(complete);
        }catch(e){if(signal?.aborted)throw e;console.warn('Story ending repair unavailable:',e.message);}
        // Never overwrite an existing saved fragment on manual repair failure.
        if(!allowTrim)return restore(original);
        const prefix=this.completePrefix(original);
        return restore(prefix.length>=8?prefix:original);
    },
    async completeTurn(prompt,state,signal,options={}){
        const local=state?.apiProvider==='koboldcpp';
        const configured=local?this.storyBudget(state,options.storyOpening):null;
        const tokens=local?Math.min(configured,Number(options.storyTokenLimit)||configured):null;
        const input=this.guidance(prompt,state,tokens||768);
        const first=await APIService.callAI(input,false,signal,!!options.silent,{...options,returnMeta:true,...(local?{max_tokens:tokens,readerStoryTurn:true,skipCharacterStops:true}:{} )});
        const data=typeof first==='string'?{text:first}:first||{text:''};
        const text=String(data.text||'').trim();
        data.limitReached=data.finishReason==='length';
        // Validate the uncommitted draft before spending another model call finishing it.
        if(typeof options.validateDraft==='function'){const issue=text?options.validateDraft(text):'empty reply';if(issue){data.invalidDraft=issue;return data;}}
        // One bounded repair pass, only for local story prose and only for unfinished text.
        // Respect stop/abort, preserve the original result if a follow-up is unavailable.
        if(local&&this.enabled()&&text&&!this.complete(text)){
            const prefix=this.completePrefix(text);
            // A short unfinished tail after ample complete prose is better removed
            // than generating a second slow request. Short passages still get repair.
            data.text=prefix.length>=500&&prefix.length>=text.length*.90&&text.length-prefix.length<=180?prefix:await this.repair(text,state,signal,'',true);
            data.repaired=data.text!==text;
            if(!this.complete(data.text)&&typeof options.validateDraft==='function'){data.invalidDraft='incomplete ending';return data;}
            if(!this.complete(data.text))throw Error('The model stopped before completing a sentence. Your action is still saved; retry with a larger response limit.');
        }
        data.text=local?String(data.text||text).trim():GenerationOptions.limit(data.text||text,state);
        return data;
    },
    lastAI(controller,state=ReactiveStore.state){
        if(!state||typeof controller._getLastVisibleChatMessage!=='function')return null;
        if(typeof TextModeController!=='undefined'&&TextModeController.isActive())return null;
        const last=controller._getLastVisibleChatMessage(),user=(state.characters||[]).find(c=>c.is_user);
        return last&&last.character_id!==user?.id?last:null;
    },
    key(state,last){return JSON.stringify([StateManager.getLibrary().active_narrative_id,last.id||last.timestamp||'',String(last.content||''),state.prompt_response_options_gen||'']);},
    cancelChoices(){
        this.nonce++;
        if(this.choiceJob)this.choiceJob.abort();
        this.choiceJob=null;this.choiceState=null;
    },
    fallbacks(){
        return [
            {prompt:'Inspect the surroundings.'},
            {prompt:'Ask for more information.'},
            {prompt:'Move toward the nearest safe position.'},
            {prompt:'Pause and observe what happens.'}
        ];
    },
    cleanChoice(value){
        let t=String(value??'').trim();
        if(!t)return '';
        // Small models often append an italicized explanation after a bold action.
        // Keep only the action the user actually chooses, not its interpreted intent.
        t=t.replace(/^\s*(?:\*{1,2})?(?:option\s*)?\d+[.)]\s*(?:\*{1,2})?\s*/i,'').replace(/^\s*[-•]\s+/u,'').replace(/^\s*action\s*:\s*/i,'');
        const italicTail=t.match(/\*{2}\s*(?:[—–-]\s*)?\*\s*(?=\S)/u);
        if(italicTail&&italicTail.index>1)t=t.slice(0,italicTail.index);
        const separator=t.match(/\s+[—–-]\s+(?=\*|[a-z])/u);
        if(separator&&separator.index>5&&t.slice(0,separator.index).trim().split(/\s+/u).length>=3&&!/^["“]/u.test(t))t=t.slice(0,separator.index);
        t=t.replace(/\s*(?:\*{1,2}|_)\s*(?:This (?:is|would|will)|A (?:defensive|cautious|methodical|curious|careful|protective)|The intention is|Hoping to)\b[\s\S]*$/i,'');
        t=t.replace(/\*{1,3}|_{2,3}|`{1,3}/g,'').trim().replace(/\s+[—–-]\s*$/u,'').replace(/\s+/gu,' ').trim();
        // Keep the first complete action, discard a second sentence of commentary.
        const first=t.match(/^(.+?[.!?][”"’']*)(?:\s+(?:This|That|It feels|A (?:defensive|cautious|methodical|curious|careful|protective)|I hope|I want|My intention|The goal|The idea)\b)/iu);
        if(first)t=first[1];
        // Never clip at a character limit (that produced unfinished choices).
        // If a model returns rambling text, use a complete first short sentence or discard it.
        const words=t.match(/\S+/gu)||[];
        if(words.length>28||t.length>240){
            const short=t.match(/^(.{8,220}?[.!?][”"’']*)(?=\s|$)/u);
            if(!short||short[1].split(/\s+/u).length>28)return '';
            t=short[1].trim();
        }
        if(t.length<3||/[,:;—–-]$/u.test(t)||/\b(?:the|a|an|to|of|and|or|but|with|for|in|on|at|as|by|my|your|their|because|while|if|hoping)\s*$/iu.test(t))return '';
        return t;
    },
    normalize(value){
        const arr=Array.isArray(value)?value:Array.isArray(value?.options)?value.options:Array.isArray(value?.choices)?value.choices:[];
        const seen=new Set(),out=[];
        for(const item of arr){
            const action=typeof item==='string'?item:(item?.action||item?.prompt||item?.text||item?.label);
            if(typeof action!=='string')continue;
            const prompt=this.cleanChoice(action),key=prompt.toLowerCase().replace(/[.!?]+$/u,'');
            if(!prompt||seen.has(key))continue;
            seen.add(key);out.push({prompt});
            if(out.length===4)break;
        }
        return out;
    },
    diversifyChoices(choices){
        // Keep distinct intentions, not four synonyms for looking at something.
        const group=t=>/^(?:inspect|scan|examine|check|observe|watch|look|focus|study|search|investigate|listen|survey|assess)\b/i.test(t)?'inspect':/^(?:ask|speak|talk|call|question|tell|request)\b/i.test(t)?'speak':/^(?:wait|pause|hold|stay)\b/i.test(t)?'wait':/^(?:leave|retreat|withdraw|back away|step back|move away)\b/i.test(t)?'leave':null;
        const used=new Set(),out=[];
        for(const c of choices){const k=group(c.prompt);if(k&&used.has(k))continue;if(k)used.add(k);out.push(c);}
        return out;
    },
    parseChoices(raw,truncated=false){
        let text=String(raw||'').trim();
        try{const parsed=JSON.parse(text.replace(/^\s*```(?:json)?\s*/i,'').replace(/\s*```\s*$/g,''));const found=this.normalize(parsed);if(found.length>=2)return found;}catch{}
        try{const a=text.indexOf('['),b=text.lastIndexOf(']');if(a>=0&&b>a){const found=this.normalize(JSON.parse(text.slice(a,b+1)));if(found.length>=2)return found;}}catch{}
        // Both multiline and compact numbered lists, plus bullet-list fallback.
        const numbered=[...text.matchAll(/(?:^|\s)(?:\*{1,2})?[1-4][.)]\s*(?:\*{1,2})?\s+([\s\S]+?)(?=\s+(?:\*{1,2})?[1-4][.)]\s|$)/gu)].map(m=>m[1].trim());
        let lines=numbered.length>=2?numbered:text.split(/\r?\n/).map(x=>x.match(/^\s*(?:[-•]|\*(?!\*))\s+(.+)$/u)).filter(Boolean).map(m=>m[1].trim());
        if(truncated&&lines.length&&!/[.!?][”"’'*)]*\s*$/u.test(lines.at(-1)))lines.pop();
        return this.normalize(lines);
    },
    choicePrompt(state,last){
        const char=(state.characters||[]).find(c=>c.is_user);
        const prior=(state.chat_history||[]).filter(m=>m?.type==='chat'&&!m.isHidden&&m.character_id===char?.id&&!m.exclusive_to_char_id).slice(-3).map(m=>String(m.content||'').slice(0,180)).join('\n');
        const latest=String(last.content||'').slice(-1800);
        const custom=GenerationOptions.custom(state,'prompt_response_options_gen',{context:prior,last_response:latest,user_character:char?.name||'the player'});
        if(custom)return custom+'\nReturn ONLY four numbered short actions or spoken lines (6–14 words). No labels, Markdown, explanations, intentions, or outcomes.';
        return 'Suggest four distinct, plausible next actions for '+(char?.name||'the player')+' in the original interactive story. Each option is ONLY a direct action or spoken line, 6–14 words, based on the newest event. Never include a category, label, Markdown, rationale, intention, feelings, explanation or outcome. Do not repeat a completed action. Output exactly four numbered lines (1. … 2. … 3. … 4. …).\nCompleted player actions (do not repeat):\n'+prior+'\nLatest scene ending:\n'+String(last.content||'').slice(-1800)+'\nFour choices:';
    },
    reviewStamp(state){
        const h=state?.chat_history||[],last=h.at(-1);
        return JSON.stringify([state?.id||state?.storyId||'',state?.narrativeId||'',h.length,last?.id||last?.timestamp||'',String(last?.content||'')]);
    },
    takeApproved(state,actorId){
        const p=this.approvedDraft;if(!p)return null;
        this.approvedDraft=null;
        if(p.stamp!==this.reviewStamp(state)||p.actorId!==actorId)return null;
        try{Diagnostics.recordProgression('approved','author-approved');}catch{}
        return p.text;
    },
    takeCompactRetry(state,actorId){
        const p=this.compactRetry;if(!p)return false;this.compactRetry=null;
        return p.stamp===this.reviewStamp(state)&&p.actorId===actorId;
    },
    renderReview(container,draft,callbacks){
        if(!container)return;
        container.replaceChildren();container.classList.remove('hidden');
        const panel=document.createElement('section');panel.className='reader-choice-panel reader-draft-review';
        const title=document.createElement('strong');title.textContent='Review the AI draft';
        const detail=document.createElement('p');detail.className='reader-choice-status';detail.textContent='Your action is saved. The AI draft may repeat the scene or ignore your action. Edit it, use it anyway, or retry with the same response length.';
        const box=document.createElement('textarea');box.rows=4;box.value=String(draft||'');box.setAttribute('aria-label','Edit AI draft');box.style.cssText='width:100%;min-height:90px;max-height:180px;background:#191b1d;border:1px solid #53595f;color:inherit;border-radius:6px;padding:8px;resize:vertical;';
        const controls=document.createElement('div');controls.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;';
        const accept=document.createElement('button');accept.type='button';accept.className='reader-primary';accept.textContent='Use this draft';accept.disabled=!box.value.trim();box.oninput=()=>accept.disabled=!box.value.trim();
        accept.onclick=()=>{const t=box.value.trim();if(t)callbacks.accept(t);};
        const retry=document.createElement('button');retry.type='button';retry.className='reader-primary';retry.textContent='Retry action';retry.onclick=()=>callbacks.retry();
        controls.append(retry,accept);panel.append(title,detail,box,controls);container.append(panel);
    },
    showDraftReview(controller,error,request){
        const state=request.state,stamp=request.stamp||this.reviewStamp(state),actorId=error.actorId||request.actorId;
        if(!actorId||ReactiveStore.state!==state||stamp!==this.reviewStamp(state))return false;
        const container=document.getElementById('response-options-container');if(!container)return false;
        this.cancelChoices();
        const valid=()=>ReactiveStore.state===state&&stamp===this.reviewStamp(state)&&!controller.RUNTIME.activeRequestAbortController&&!UIManager.RUNTIME.streamingInterval;
        const run=()=>controller.triggerAIResponse(actorId,request.userMessage||'',!!request.isAfterMove,request.targetIndex??null,null,request.userImages||[]);
        this.renderReview(container,error.draft,{accept:text=>{
            if(!valid())return;controller._clearResponseOptions();
            this.approvedDraft={stamp,actorId,text};run();
        },retry:()=>{
            if(!valid())return;controller._clearResponseOptions();
            this.compactRetry={stamp,actorId};run();
        }});
        controller.updateChatInputShrinkState();
        return true;
    },
    renderChoices(controller,key,options,status,fixture=null){
        const container=fixture?.container||document.getElementById('response-options-container');if(!container)return;
        // Preserve the draft in the custom field when AI-specific options replace starter actions.
        if(container.dataset.readerKey!==key||!container.querySelector('.reader-choice-panel')){
            container.dataset.readerKey=key;
            container.innerHTML='<section class="reader-choice-panel" aria-label="Story actions"><header class="reader-choice-head"><strong>What do you do next?</strong><button type="button" class="reader-custom-toggle">Write my own</button></header><div class="reader-choice-status" role="status" aria-live="polite"></div><div class="reader-choice-list"></div><form class="reader-custom-form hidden"><label for="reader-custom-action">Your action</label><textarea id="reader-custom-action" rows="2" placeholder="Describe what your character does or says…"></textarea><button type="submit" class="reader-primary">Send my action</button></form></section>';
        }
        const form=container.querySelector('.reader-custom-form'),input=form.querySelector('textarea');
        container.querySelector('.reader-custom-toggle').onclick=()=>{if(fixture)form.classList.remove('hidden');else this.openCustom();};
        form.onsubmit=e=>{e.preventDefault();if(fixture){if(input.value.trim())fixture.onAction(input.value.trim());}else this.submitCustom();};
        const list=container.querySelector('.reader-choice-list');list.replaceChildren();
        options.forEach((opt,i)=>{
            const button=document.createElement('button');button.type='button';button.className='reader-choice-card';
            const number=document.createElement('span');number.className='reader-choice-number';number.textContent=String(i+1);
            const action=document.createElement('span');action.className='reader-choice-text';
            const prompt=document.createElement('span');prompt.textContent=opt.prompt;action.append(prompt);
            button.append(number,action);button.addEventListener('click',()=>fixture?fixture.onAction(opt.prompt):this.submitAction(opt.prompt,key));list.append(button);
        });
        container.querySelector('.reader-choice-status').textContent=status||'';
        container.classList.remove('hidden');
        if(fixture)return;
        controller.updateChatInputShrinkState();
        const chat=document.getElementById('chat-window');if(chat)chat.scrollTop=chat.scrollHeight;
    },
    openCustom(){
        const form=document.querySelector('.reader-custom-form');if(!form)return;form.classList.remove('hidden');
        const input=document.getElementById('reader-custom-action'),composer=document.getElementById('chat-input');
        if(input){if(!input.value&&composer?.value)input.value=composer.value;input.focus();}
    },
    submitCustom(){
        const input=document.getElementById('reader-custom-action');
        if(input)this.submitAction(input.value,this.choiceState?.key);
    },
    async submitAction(action,key){
        const controller=NarrativeController,state=ReactiveStore.state;
        const text=String(action||'').trim();
        const valid=()=>{const last=this.lastAI(controller,ReactiveStore.state);return ReactiveStore.state===state&&last&&key&&key===this.key(state,last);};
        if(!text||!valid()||this.submitting)return;
        this.submitting=true;
        try{
            for(let i=0;i<35&&controller.RUNTIME.activeRequestAbortController&&valid();i++)await new Promise(r=>setTimeout(r,80));
            if(!valid()||controller.RUNTIME.activeRequestAbortController)return;
            const input=document.getElementById('chat-input');if(!input)return;
            controller._clearResponseOptions();input.value=text;controller.sendMessage();
        }finally{this.submitting=false;}
    },
    async requestChoices(controller){
        const state=ReactiveStore.state,last=this.lastAI(controller,state);
        if(!state?.enableResponseOptions||!last)return false;
        const key=this.key(state,last);
        if(this.choiceState?.key===key)return true;
        this.cancelChoices();
        const cached=this.choiceCache.get(key);
        const job=new AbortController(),serial=this.nonce;this.choiceJob=job;
        this.choiceState={key,options:cached||this.fallbacks()};
        const canAsk=controller._isModelConfigured(state);
        this.renderChoices(controller,key,this.choiceState.options,cached?'Scene-specific choices':canAsk?'Starter choices · preparing scene-specific options…':'Starter choices · write your own anytime');
        if(cached||!canAsk){this.choiceJob=null;return true;}
        const valid=()=>!job.signal.aborted&&this.nonce===serial&&ReactiveStore.state===state&&state.enableResponseOptions&&this.lastAI(controller,state)&&this.key(state,this.lastAI(controller,state))===key;
        try{
            // The main generation has finished streaming but its controller is cleared in finally.
            // Wait briefly rather than competing for the single local inference slot.
            for(let i=0;i<35&&controller.RUNTIME.activeRequestAbortController&&valid();i++)await new Promise(r=>setTimeout(r,80));
            if(!valid())return false;
            if(controller.RUNTIME.activeRequestAbortController)throw Error('Reader busy');
            const result=await APIService.callAI(this.choicePrompt(state,last),false,job.signal,true,{returnMeta:true,max_tokens:192,skipCharacterStops:true,readerAuxiliary:true,timeoutMs:90000,mobileAgent:'choices'});
            if(!valid())return false;
            let choices=this.diversifyChoices(this.parseChoices(typeof result==='string'?result:result?.text,result?.finishReason==='length'));
            if(!choices.length)throw Error('No usable choices');
            // Keep useful alternatives even when a small model returns fewer than four.
            const partial=choices.length<4;
            if(partial)choices=this.normalize([...this.diversifyChoices([...choices,...this.fallbacks(),{prompt:'Step back and consider a different approach.'},{prompt:'Proceed with the current objective.'}]),...choices]);
            if(this.choiceCache.size>=12)this.choiceCache.delete(this.choiceCache.keys().next().value);
            this.choiceCache.set(key,choices);
            this.choiceState.options=choices;
            this.renderChoices(controller,key,choices,partial?'Scene-specific and starter choices':'Scene-specific choices');
        }catch(e){if(valid())this.renderChoices(controller,key,this.choiceState.options,'Starter choices · write your own anytime');}
        finally{if(this.choiceJob===job)this.choiceJob=null;}
        return true;
    },
    renderRepair(controller){
        const el=document.getElementById('reader-repair-container');if(!el)return;
        const state=ReactiveStore.state,last=this.lastAI(controller,state);
        const show=state?.apiProvider==='koboldcpp'&&last&&String(last.content||'').trim().length>=20&&!this.complete(last.content);
        el.classList.toggle('hidden',!show);
    },
    async repairLast(){
        const controller=NarrativeController,state=ReactiveStore.state,last=this.lastAI(controller,state);
        if(!last||state.apiProvider!=='koboldcpp'||controller.RUNTIME.activeRequestAbortController||this.complete(last.content))return;
        const original=String(last.content||''),index=state.chat_history.indexOf(last);
        if(index<0)return;
        controller._clearResponseOptions();
        const request=new AbortController();controller.RUNTIME.activeRequestAbortController=request;
        const button=document.getElementById('reader-repair-button');if(button){button.disabled=true;button.textContent='Finishing sentence…';}
        UIManager.setButtonToStopMode();
        try{
            const text=await this.repair(original,state,request.signal,'',false);
            if(request.signal.aborted||ReactiveStore.state!==state||state.chat_history[index]!==last||last.content!==original)return;
            if(text!==original){controller.startStreamingResponse(last.character_id,text,last.emotion||'neutral',index,last.images||[],last.thinking||null);}
            else UIManager.showNotification('Could not finish the sentence. Original text kept.');
        }catch(e){if(!request.signal.aborted)UIManager.showNotification('Could not finish the sentence. Original text kept.');}
        finally{
            if(controller.RUNTIME.activeRequestAbortController===request){controller.RUNTIME.activeRequestAbortController=null;UIManager.setButtonToSendMode();}
            if(button){button.disabled=false;button.textContent='Finish last sentence';}
            this.renderRepair(controller);controller.maybeGenerateResponseOptions();
        }
    }
};
