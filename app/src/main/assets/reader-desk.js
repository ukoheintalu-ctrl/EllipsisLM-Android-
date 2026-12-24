/* EllipsisLM Android: original offline reader utilities, with no new dependencies. */
const ReaderDesk = {
    modal:null,active:false,rewrite:null,searchNonce:0,limit:40,
    state(){return typeof ReactiveStore!=='undefined'&&ReactiveStore.state||StateManager.getState();},
    key(s){return String(s?.id||'')+':'+String(s?.narrativeId||'');},
    privateThread(){return typeof TextModeController!=='undefined'&&TextModeController.isActive();},
    busy(){return !!(this.active||NarrativeController.RUNTIME.activeRequestAbortController||UIManager.RUNTIME.streamingInterval||ReactiveStore._isSavingPaused||ReactiveStore._isSaving||ReactiveStore._blockAutoSave);},
    publicMessage(m){return !!(m&&m.type==='chat'&&!m.isHidden&&!m.exclusive_to_char_id&&typeof m.content==='string');},
    words(text){return (String(text||'').trim().match(/\S+/gu)||[]).length;},
    pins(s){return typeof s?.reader_pins==='string'?s.reader_pins:'';},
    guidance(s){return this.rewrite?.key===this.key(s)?this.rewrite.text:'';},
    normalize(text){return String(text||'').normalize('NFKC').toLocaleLowerCase();},
    async search(history,keyword,before=history.length,isCurrent=()=>true){
        const q=this.normalize(keyword).trim(), hits=[];if(!q)return {hits,next:null};
        let count=0;
        for(let i=Math.min(history.length,before)-1;i>=0;i--){
            if(++count%200===0){await new Promise(r=>setTimeout(r,0));if(!isCurrent())return null;}
            const m=history[i];if(!this.publicMessage(m))continue;
            const at=this.normalize(m.content).indexOf(q);if(at<0)continue;
            if(hits.length===this.limit)return {hits,next:i+1};
            const start=Math.max(0,at-70),end=Math.min(m.content.length,at+q.length+115);
            hits.push({index:i,id:m.id,preview:(start?'…':'')+m.content.slice(start,end)+(end<m.content.length?'…':''),characterId:m.character_id});
        }
        return {hits,next:null};
    },
    count(history){let words=0,messages=0;for(const m of history){if(this.publicMessage(m)){words+=this.words(m.content);messages++;}}return {words,messages};},
    jump(index,id,key){
        const s=this.state(),h=s?.chat_history||[];
        if(this.privateThread()||this.busy()||key!==this.key(s)||!this.publicMessage(h[index])||(id&&h[index].id!==id)){this.toast('History changed or story is busy. Search again.',true);return false;}
        const start=Math.max(0,Math.min(index-10,h.length-StoryMemory.pageSize));
        StoryMemory.historyPage={key:StoryMemory.key(s.id||'',s.narrativeId||''),total:h.length,start,end:Math.min(h.length,start+StoryMemory.pageSize)};
        this.close();UIManager.renderChat();
        requestAnimationFrame(()=>document.getElementById('message-content-'+index)?.scrollIntoView({block:'center',behavior:'auto'}));
        return true;
    },
    toast(message,error=false){UIManager.showToast(message,error);},
    async savePins(text){
        const s=this.state();if(!s?.narrativeId||this.privateThread()||this.busy())throw Error('Wait for the story to finish saving or generating.');
        if(this.words(text)>1000)throw Error('Keep pinned facts within 1,000 words.');
        const old=this.pins(s);s.reader_pins=String(text).trim();
        this.active=true;
        try{
            await ReactiveStore.forceSave();
            const saved=await DBService.getNarrative(s.narrativeId);
            if(this.pins(saved?.state)!==s.reader_pins||!saved)throw Error('Could not verify the saved facts. Check device storage and try again.');
        }catch(e){if(this.key(s)===this.key(this.state()))s.reader_pins=old;throw e;}finally{this.active=false;}
    },
    async guidedRetry(text){
        const s=this.state(),t=String(text||'').trim();
        if(!t||this.words(t)>1000)throw Error('Enter revision guidance, up to 1,000 words.');
        if(!s?.narrativeId||this.privateThread()||this.busy())throw Error('Wait for the current turn to finish.');
        const h=s.chat_history||[], last=h.findLast(m=>m&&m.type==='chat'&&!m.isHidden);
        if(!this.publicMessage(last)||StoryMemory.isPlayer(last,StoryMemory.activePlayer(s)))throw Error('There is no completed AI scene to revise.');
        this.rewrite={key:this.key(s),text:t};this.active=true;
        this.close();
        try{await NarrativeController.handleRegen();}finally{this.rewrite=null;this.active=false;}
    },
    async checkpoint(name){
        const s=this.state(),title=String(name||'').trim();
        if(!title||title.length>160)throw Error('Use a name of 1–160 characters.');
        if(!s?.narrativeId||this.privateThread()||this.busy())throw Error('Wait for the current turn and saves to finish.');
        this.active=true;
        let newId=null,committed=false;
        try{
            await ReactiveStore.forceSave();
            const narrative=await DBService.getNarrative(s.narrativeId);
            const story=await DBService.getStory(s.id);
            if(!narrative||!story||this.key(this.state())!==this.key(s))throw Error('The active story changed.');
            const saved=narrative.state?.chat_history||[], live=s.chat_history||[];
            if(saved.length!==live.length||!saved.every((m,i)=>m?.id===live[i]?.id&&m?.content===live[i]?.content)||this.pins(narrative.state)!==this.pins(s))throw Error('The latest turn could not be verified on disk. Try again after saving.');
            const copy=JSON.parse(JSON.stringify(narrative));newId=UTILITY.uuid();
            copy.id=newId;copy.story_id=s.id;copy.name=title;copy.last_modified=new Date().toISOString();
            copy.state.reader_checkpoint={parentId:s.narrativeId,atMessageCount:saved.length,created:copy.last_modified};
            if(!await DBService.saveNarrative(copy))throw Error('Could not save the new checkpoint.');
            const fresh=await DBService.getStory(s.id);if(!fresh)throw Error('Story no longer exists.');
            const stub={id:newId,name:title,last_modified:copy.last_modified};
            fresh.narratives=[...(fresh.narratives||[]),stub];fresh.last_modified=copy.last_modified;
            if(!await DBService.saveStory(fresh))throw Error('Could not register the checkpoint.');
            committed=true;
            const lib=StateManager.getLibrary(),entry=lib.stories.find(x=>x.id===s.id);
            if(entry){entry.narratives=fresh.narratives;entry.last_modified=fresh.last_modified;}
            return stub;
        }catch(e){if(newId&&!committed)try{await DBService.deleteNarrative(newId);}catch(cleanup){console.warn('Reader checkpoint cleanup:',cleanup);}throw e;}finally{this.active=false;}
    },
    exportText(){
        const s=this.state();if(!s?.narrativeId||this.privateThread()||this.busy())throw Error('Open a story and wait for it to finish.');
        const names=new Map((s.characters||[]).map(c=>[c.id,c.name]));
        const parts=[String(s.narrativeName||'Story')+'\n\n'];
        for(const m of s.chat_history||[]){if(!this.publicMessage(m))continue;parts.push(String(names.get(m.character_id)||m.sender_name||'Narrator')+'\n',m.content,'\n\n');}
        const file=String(s.narrativeName||'story').replace(/[^\p{L}\p{N} _-]/gu,'_').slice(0,80)||'story';
        const url=URL.createObjectURL(new Blob(parts,{type:'text/plain;charset=utf-8'}));
        const a=document.createElement('a');a.download=file+'.txt';a.href=url;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    },
    syncButton(){
        const button=document.getElementById('reader-desk-trigger');if(button)button.hidden=!this.state()?.narrativeId||this.privateThread();
    },
    close(){this.searchNonce++;if(this.modal){const d=this.modal;this.modal=null;d.close();d.remove();}},
    open(){
        const s=this.state();if(!s?.narrativeId||this.privateThread())return;
        if(this.modal){this.modal.focus();return;}
        const key=this.key(s),d=document.createElement('dialog');d.className='reader-desk';d.setAttribute('aria-label','Story toolbox');
        // Fixed markup only; authored text is set through value/textContent.
        d.innerHTML='<header><div><h2>Story toolbox</h2><p id="rd-count">Counting history…</p></div><button type="button" id="rd-close">Close</button></header><main><section><label for="rd-search">Search entire story</label><div class="rd-row"><input id="rd-search" type="search" placeholder="Character, event, place…" autocomplete="off"><button type="button" id="rd-find">Find</button></div><p id="rd-result" role="status"></p><div id="rd-hits"></div><button type="button" id="rd-more" hidden>More matches</button></section><section><label for="rd-pins">Pinned plot facts</label><p>Facts the narrator should remember, even if they occurred long ago. Up to 1,000 words saved; relevant excerpts fit into the model context.</p><textarea id="rd-pins" rows="5" placeholder="Character identity, rules, promises, essential events…"></textarea><div class="rd-row"><span id="rd-pin-count"></span><button type="button" id="rd-save">Save facts</button></div></section><section><label for="rd-rewrite">Revise the latest AI scene</label><p>One-time guidance. Your previous version is kept. Long instructions are excerpted to fit your model.</p><textarea id="rd-rewrite" rows="3" placeholder="What should change? For example: advance to the next event and keep my character under my control."></textarea><button type="button" id="rd-regenerate">Retry with guidance</button></section><section><label for="rd-checkpoint">Save alternate playthrough</label><p>Copy the current transcript and narrative state into a new save. The original remains intact. World settings remain shared.</p><div class="rd-row"><input id="rd-checkpoint" maxlength="160" placeholder="Checkpoint name"><button type="button" id="rd-create">Save copy</button></div><p id="rd-checkpoint-status" role="status"></p></section><section><button type="button" id="rd-export">Export complete public story (.txt)</button></section><p id="rd-status" role="status"></p></main>';
        const $=id=>d.querySelector('#'+id),status=$('rd-status'), guard=()=>this.modal===d&&this.key(this.state())===key;
        let next=null,lastQuery='';
        const renderResults=async(more=false)=>{
            if(!guard())return;
            const q=$('rd-search').value.trim(),nonce=++this.searchNonce;
            if(!more||q!==lastQuery){next=null;$('rd-hits').replaceChildren();lastQuery=q;}
            $('rd-more').hidden=true;$('rd-result').textContent=q?'Searching…':'Enter a search term.';
            if(!q)return;
            const result=await this.search(s.chat_history||[],q,next??(s.chat_history||[]).length,()=>guard()&&this.searchNonce===nonce);
            if(!result||!guard()||this.searchNonce!==nonce)return;
            for(const hit of result.hits){
                const b=document.createElement('button');b.type='button';b.className='rd-hit';
                const title=document.createElement('strong');title.textContent='Message '+(hit.index+1).toLocaleString()+' · '+((s.characters||[]).find(c=>c.id===hit.characterId)?.name||'Narrator');
                const preview=document.createElement('span');preview.textContent=hit.preview;b.append(title,preview);b.onclick=()=>this.jump(hit.index,hit.id,key);$('rd-hits').append(b);
            }
            next=result.next;$('rd-more').hidden=next===null;$('rd-result').textContent=$('rd-hits').children.length?$('rd-hits').children.length.toLocaleString()+' matching messages shown':'No matches.';
        };
        const doAction=async(button,fn)=>{
            if(!guard())return;button.disabled=true;status.textContent='';
            try{await fn();}catch(e){if(guard())status.textContent=e.message||String(e);else this.toast(e.message||String(e),true);}finally{button.disabled=false;}
        };
        $('rd-close').onclick=()=>this.close();d.addEventListener('cancel',e=>{e.preventDefault();this.close();});
        $('rd-find').onclick=()=>renderResults();$('rd-more').onclick=()=>renderResults(true);
        $('rd-search').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();renderResults();}});
        $('rd-pins').value=this.pins(s);
        const pinCount=()=>{$('rd-pin-count').textContent=this.words($('rd-pins').value).toLocaleString()+' / 1,000 words';};pinCount();$('rd-pins').oninput=pinCount;
        $('rd-save').onclick=()=>doAction($('rd-save'),async()=>{await this.savePins($('rd-pins').value);if(guard()){status.textContent='Pinned facts saved.';this.toast('Pinned facts saved.');}});
        $('rd-regenerate').onclick=()=>doAction($('rd-regenerate'),()=>this.guidedRetry($('rd-rewrite').value));
        $('rd-checkpoint').value=(s.narrativeName||'Story').slice(0,130)+' — checkpoint';
        $('rd-create').onclick=()=>doAction($('rd-create'),async()=>{const copy=await this.checkpoint($('rd-checkpoint').value);if(!guard())return;const p=$('rd-checkpoint-status');p.textContent='Saved '+copy.name+'. ';const b=document.createElement('button');b.type='button';b.textContent='Open copy';b.onclick=()=>{if(!guard()||this.busy()){this.toast('Wait for the story to finish.',true);return;}this.close();AppController.loadNarrative(s.id,copy.id);};p.append(b);});
        $('rd-export').onclick=()=>doAction($('rd-export'),()=>this.exportText());
        this.modal=d;document.body.append(d);d.showModal();$('rd-close').focus();
        setTimeout(()=>{if(guard()){const c=this.count(s.chat_history||[]);$('rd-count').textContent=c.words.toLocaleString()+' words · '+c.messages.toLocaleString()+' messages';}},0);
    }
};
