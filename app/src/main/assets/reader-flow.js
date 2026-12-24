/* EllipsisLM mobile narrative flow: turn completion and opt-in choice-of-action.
 * The current player action remains editable; all inference uses the configured provider. */
const ReaderFlow = {
    choiceJob:null, choiceState:null, choiceCache:new Map(), nonce:0,
    storyBudget(state, opening=false){
        const ctx=Math.max(1024,Math.min(16384,Number(state?.koboldcpp_context_size)||4096));
        const configured=Math.max(64,Number(StateManager.data.globalSettings.readerMaxTokens)||768);
        const length=state?.responseLength||'normal', profile=MobileEdition.profile();
        const fast={short:192,medium:384,normal:384,long:512,novel:768};
        const balanced={short:256,medium:512,normal:512,long:768,novel:1024};
        const target=opening?256:profile==='full'?configured:(profile==='balanced'?balanced:fast)[length]||384;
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
        if(!t)return false;
        // Sentence punctuation followed by optional closing dialogue/Markdown marks.
        return /[.!?…][”’"'»\])}*_~`]*\s*$/u.test(t) && !/\b(?:Mr|Mrs|Ms|Dr|Prof|St|vs|e\.g|i\.e)\.[”’"'»\])}*_~`]*$/i.test(t);
    },
    completePrefix(text){
        const t=String(text||'').trim();
        let end=0;
        for(const m of t.matchAll(/[.!?…]+[”’"'»\])}*_~`]*(?=\s|$)/gu)){
            const i=m.index+m[0].length;
            const prev=t.slice(Math.max(0,i-15),i);
            if(!/\b(?:Mr|Mrs|Ms|Dr|Prof|St|vs|e\.g|i\.e)\.[”’"'»\])}*_~`]*$/i.test(prev))end=i;
        }
        return t.slice(0,end).trim();
    },
    guidance(prompt,state,tokens){
        let text=typeof prompt==='string'?prompt:String(prompt?.text||'');
        const words=Math.max(35,Math.floor(tokens*.62));
        const instruction='\n\nWriting budget: aim for about '+words+' words or fewer. Finish on a complete sentence with natural punctuation and a clear point for the player to act. Do not leave an unfinished sentence. Do not list action choices in the story text.\n';
        const marker='## NEXT RESPONSE';
        const pos=text.lastIndexOf(marker);
        text=pos>=0?text.slice(0,pos)+instruction+text.slice(pos):text+instruction;
        // The small-model profile uses a bounded prompt. Leave room for the larger story reply.
        if(MobileEdition.isFast(state)){
            const ctx=Math.max(1024,Math.min(16384,Number(state.koboldcpp_context_size)||4096));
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
        const tokens=local?this.storyBudget(state,options.storyOpening):null;
        const input=local?this.guidance(prompt,state,tokens):prompt;
        const first=await APIService.callAI(input,false,signal,!!options.silent,{...options,returnMeta:true,...(local?{max_tokens:tokens,readerStoryTurn:true}:{} )});
        const data=typeof first==='string'?{text:first}:first||{text:''};
        const text=String(data.text||'').trim();
        data.limitReached=data.finishReason==='length';
        // One bounded repair pass, only for local story prose and only for unfinished text.
        // Respect stop/abort, preserve the original result if a follow-up is unavailable.
        if(local&&this.enabled()&&text&&!this.complete(text)){
            data.text=await this.repair(text,state,signal,'',true);
            data.repaired=data.text!==text;
            if(!this.complete(data.text))throw Error('The model stopped before completing a sentence. Your action is still saved; retry with a larger response limit.');
        }
        return data;
    },
    lastAI(controller,state=ReactiveStore.state){
        if(!state||typeof controller._getLastVisibleChatMessage!=='function')return null;
        if(typeof TextModeController!=='undefined'&&TextModeController.isActive())return null;
        const last=controller._getLastVisibleChatMessage(),user=(state.characters||[]).find(c=>c.is_user);
        return last&&last.character_id!==user?.id?last:null;
    },
    key(state,last){return JSON.stringify([StateManager.getLibrary().active_narrative_id,last.id||last.timestamp||'',String(last.content||'')]);},
    cancelChoices(){
        this.nonce++;
        if(this.choiceJob)this.choiceJob.abort();
        this.choiceJob=null;this.choiceState=null;
    },
    fallbacks(){
        return [
            {label:'Investigate',prompt:'I take a closer look at what is happening before making a decision.'},
            {label:'Ask',prompt:'I ask the people present for more information about the situation.'},
            {label:'Take action',prompt:'I act on the most immediate problem, staying alert to the consequences.'},
            {label:'Reconsider',prompt:'I step back and consider a different approach before proceeding.'}
        ];
    },
    normalize(value){
        const arr=Array.isArray(value)?value:Array.isArray(value?.options)?value.options:Array.isArray(value?.choices)?value.choices:[];
        const seen=new Set(),out=[];
        for(const item of arr){
            const action=typeof item==='string'?item:(item?.prompt||item?.action||item?.text||item?.description||item?.label);
            if(typeof action!=='string')continue;
            const prompt=action.replace(/^\s*(?:[-*]|\d+[.)])\s*/,'').trim().slice(0,220);
            if(prompt.length<8||seen.has(prompt.toLowerCase()))continue;
            seen.add(prompt.toLowerCase());
            const label=typeof item==='object'&&typeof item.label==='string'?item.label.trim().slice(0,60):'';
            out.push({label:label&&label!==prompt?label:'',prompt});
            if(out.length===4)break;
        }
        return out;
    },
    parseChoices(raw){
        let text=String(raw||'').trim();
        try{const parsed=JSON.parse(text.replace(/^\s*```(?:json)?\s*/i,'').replace(/\s*```\s*$/g,''));const found=this.normalize(parsed);if(found.length>=2)return found;}catch{}
        try{const a=text.indexOf('['),b=text.lastIndexOf(']');if(a>=0&&b>a){const found=this.normalize(JSON.parse(text.slice(a,b+1)));if(found.length>=2)return found;}}catch{}
        // Gemma and other small models frequently output numbered lines instead of JSON.
        const lines=text.split(/\r?\n/).map(x=>x.match(/^\s*(?:\d+[.)]|[-*])\s+(.+)$/)).filter(Boolean).map(m=>m[1].replace(/^\*\*|\*\*$/g,'').trim());
        const first=this.normalize(lines);if(first.length>=2)return first;
        const inline=[...text.matchAll(/(?:^|\s)[1-4][.)]\s+(.+?)(?=\s+[1-4][.)]\s|$)/gs)].map(m=>m[1].trim());
        return this.normalize(inline);
    },
    choicePrompt(state,last){
        const char=(state.characters||[]).find(c=>c.is_user);
        const prior=(state.chat_history||[]).filter(m=>m?.type==='chat'&&!m.isHidden&&(!m.exclusive_to_char_id||m.exclusive_to_char_id===char?.id)).slice(-3,-1).map(m=>String(m.content||'').slice(-400)).join('\n');
        return 'Suggest four distinct, plausible next actions for '+(char?.name||'the player')+' in the original interactive story. Each option must be a short first-person action or dialogue, 8–20 words, with a different approach. Use the latest scene details. Do not narrate outcomes, decide the player action, or include explanation. Output exactly four numbered lines (1. … 2. … 3. … 4. …).\nEarlier context:\n'+prior+'\nLatest scene:\n'+String(last.content||'').slice(-1800)+'\nFour choices:';
    },
    renderChoices(controller,key,options,status){
        const container=document.getElementById('response-options-container');if(!container)return;
        // Preserve the draft in the custom field when AI-specific options replace starter actions.
        if(container.dataset.readerKey!==key||!container.querySelector('.reader-choice-panel')){
            container.dataset.readerKey=key;
            container.innerHTML='<section class="reader-choice-panel" aria-label="Story actions"><header class="reader-choice-head"><strong>What do you do next?</strong><button type="button" class="reader-custom-toggle" onclick="ReaderFlow.openCustom()">Write my own</button></header><div class="reader-choice-status" role="status" aria-live="polite"></div><div class="reader-choice-list"></div><form class="reader-custom-form hidden" onsubmit="ReaderFlow.submitCustom();return false;"><label for="reader-custom-action">Your action</label><textarea id="reader-custom-action" rows="2" placeholder="Describe what your character does or says…" maxlength="4000"></textarea><button type="submit" class="reader-primary">Send my action</button></form></section>';
        }
        const list=container.querySelector('.reader-choice-list');list.replaceChildren();
        options.forEach((opt,i)=>{
            const button=document.createElement('button');button.type='button';button.className='reader-choice-card';
            const number=document.createElement('span');number.className='reader-choice-number';number.textContent=String(i+1);
            const action=document.createElement('span');action.className='reader-choice-text';
            if(opt.label){const title=document.createElement('strong');title.textContent=opt.label;action.append(title);}
            const prompt=document.createElement('span');prompt.textContent=opt.prompt;action.append(prompt);
            button.append(number,action);button.addEventListener('click',()=>this.submitAction(opt.prompt,key));list.append(button);
        });
        container.querySelector('.reader-choice-status').textContent=status||'';
        container.classList.remove('hidden');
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
    submitAction(action,key){
        const controller=NarrativeController,state=ReactiveStore.state,last=this.lastAI(controller,state);
        const text=String(action||'').trim();
        if(!text||!last||!key||key!==this.key(state,last)||controller.RUNTIME.activeRequestAbortController)return;
        const input=document.getElementById('chat-input');if(!input)return;
        // Cancel pending suggestion generation before the story generation starts.
        controller._clearResponseOptions();
        input.value=text;controller.sendMessage();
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
            const result=await APIService.callAI(this.choicePrompt(state,last),false,job.signal,true,{max_tokens:192,skipCharacterStops:true,readerAuxiliary:true,timeoutMs:45000});
            if(!valid())return false;
            let choices=this.parseChoices(typeof result==='string'?result:result?.text);
            if(choices.length<2)throw Error('No usable choices');
            // Keep useful alternatives even when a small model returns fewer than four.
            const partial=choices.length<4;
            if(partial)choices=choices.concat(this.fallbacks().slice(0,4-choices.length));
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
