/* EllipsisLM Android: free-only network and native integrations. */
(() => {
    'use strict';
    const allowed = Object.freeze(['openrouter/free','openai/gpt-oss-120b:free','openai/gpt-oss-20b:free']);
    const native = window.EllipsisNative;
    const originalFetch = window.fetch.bind(window);
    const pending = new Map(), streams = new Map();
    let seq = 0;
    const uid = () => 'android-'+Date.now()+'-'+(++seq);
    function call(action, payload={}) {
        if (!native) return Promise.reject(new Error('Native Android service is unavailable.'));
        const id=uid();
        return new Promise((resolve,reject) => {
            // A document picker may legitimately wait for the user. Other
            // bridge calls must release their pending entry on failure/timeout.
            const timer=action==='saveFinish'?null:setTimeout(()=>{
                if(pending.delete(id))reject(new Error('Android operation timed out.'));
            },action.startsWith('storyMemory')?20000:30000);
            const clear=()=>{if(timer!==null)clearTimeout(timer);};
            pending.set(id,{resolve:v=>{clear();resolve(v);},reject:e=>{clear();reject(e);}});
            try{native.postMessage(JSON.stringify({id,action,...payload}));}
            catch(e){pending.delete(id);clear();reject(e);}
        });
    }
    function finish(s,id,error) {
        streams.delete(id);
        if (s.signal) s.signal.removeEventListener('abort',s.abort);
        // A consumer may already have cancelled/closed its ReadableStream.
        // Never allow that race to prevent native socket cancellation.
        try{
            if(error){if(s.controller)s.controller.error(error);else s.reject(error);}
            else if(s.controller)s.controller.close();
            else if(!s.headers)s.reject(new Error('Local response ended before headers.'));
        }catch{}
    }
    if(native) native.onmessage = ({data}) => {
        let msg; try { msg=JSON.parse(data); } catch { return; }
        if(msg.event==='speech') { window.dispatchEvent(new CustomEvent('ellipsis-speech',{detail:msg.active})); return; }
        if(msg.event?.startsWith('kobold')) {
            const s=streams.get(msg.id);
            if(!s)return;
            if(msg.event==='koboldHeaders') {
                if(s.headers)return;s.headers=true;
                try{
                    const empty=[204,205,304].includes(msg.status);
                    const body=empty?null:new ReadableStream({start(controller){s.controller=controller;},cancel(){s.abort();}});
                    s.resolve(new Response(body,{status:msg.status,headers:{'Content-Type':msg.contentType}}));
                }catch(e){finish(s,msg.id,e);s.reject(e);}
            } else if(msg.event==='koboldChunk' && s.controller) {
                try{s.controller.enqueue(Uint8Array.from(atob(msg.data),c=>c.charCodeAt(0)));}catch(e){s.abort();}
            } else if(msg.event==='koboldEnd') finish(s,msg.id);
            else if(msg.event==='koboldError') finish(s,msg.id,new TypeError(msg.detail));
            return;
        }
        // Native validation errors arrive as ordinary bridge replies.
        const stream=streams.get(msg.id);
        if(stream&&!msg.ok){finish(stream,msg.id,new TypeError(msg.detail||'Local request rejected.'));return;}
        const p=pending.get(msg.id);
        if(p){pending.delete(msg.id);msg.ok?p.resolve(msg.detail):p.reject(new Error(msg.detail));}
    };
    function localFetch(url, method, body, signal) {
        if (!native) return originalFetch(url.href,{method,body,signal});
        const id=uid();
        return new Promise((resolve,reject)=>{
            const s={resolve,reject,signal};
            s.abort=()=>{
                if(!streams.has(id))return;
                finish(s,id,new DOMException('Aborted','AbortError'));
                call('koboldAbort',{target:id}).catch(()=>{});
            };
            streams.set(id,s);
            if(signal?.aborted){s.abort();return;}
            signal?.addEventListener('abort',s.abort,{once:true});
            try{native.postMessage(JSON.stringify({id,action:'kobold',path:url.pathname,method,body:body||''}));}catch(e){finish(s,id,e);}
        });
    }
    // Fail closed on the server's actual advertised model, not the saved model
    // setting or a user-supplied request alias. Recheck every generation so a
    // Termux restart into the old model cannot reuse a stale approval.
    const localProfiles=Object.freeze({
        fast:Object.freeze({key:'fast',label:'Fast',name:'Qwen2.5 3B Instruct',id:'qwen2.5-3b-instruct-q4_k_m',size:'2.1 GB'}),
        balanced:Object.freeze({key:'balanced',label:'Balanced',name:'Qwen3 4B Instruct 2507',id:'qwen3-4b-instruct-2507-q4_k_m',size:'2.5 GB'}),
        storytelling:Object.freeze({key:'storytelling',label:'Storytelling',name:'Stheno 8B v3.2',id:'l3-8b-stheno-v3.2-q4_k_m',size:'4.92 GB'})
    });
    function localModelProfile(id){
        if(typeof id!=='string')return null;
        const name=id.trim().toLowerCase().replace(/^koboldcpp\//,'').replace(/\.gguf$/,'');
        return Object.values(localProfiles).find(p=>p.id===name)||null;
    }
    const isRequiredLocalModel=id=>!!localModelProfile(id);
    async function checkLocalProfile(button){
        const panel=button.closest('[data-local-model-panel]'),output=panel?.querySelector('[data-local-model-status]');
        if(!output)return;button.disabled=true;output.textContent='Checking Termux…';
        try{const id=await verifyLocalModel();const active=localModelProfile(id);const probe=await MobileAgents.probeContext({koboldcpp_url:'http://127.0.0.1:5001'});output.textContent='Running: '+active.label+' — '+active.name+'. '+(probe.source==='allocated'?'Allocated context: '+probe.value.toLocaleString()+' tokens.':'Server capacity not verified; safe fallback is 4096.');}
        catch(e){output.textContent=e.message;}finally{button.disabled=false;}
    }
    async function applyLocalContext(button){
        const panel=button.closest('[data-local-model-panel]'),output=panel?.querySelector('[data-local-model-status]');
        if(!output)return;button.disabled=true;
        try{
            const active=localModelProfile(await verifyLocalModel()),probe=await MobileAgents.probeContext({koboldcpp_url:'http://127.0.0.1:5001'});
            if(probe.source!=='allocated'||!probe.value)throw Error('Cannot verify allocated capacity. No settings changed.');
            const n=Math.min(active.key==='storytelling'?8192:32768,probe.value);
            StateManager.data.globalSettings.koboldcpp_context_size=n;
            if(typeof ReactiveStore!=='undefined'&&ReactiveStore.state)ReactiveStore.state.koboldcpp_context_size=n;
            const input=document.getElementById('koboldcpp-context-size-input');if(input)input.value=n;
            StateManager.saveGlobalSettings();
            output.textContent='App context set to '+n.toLocaleString()+' tokens; server allocated '+probe.value.toLocaleString()+'.';
        }catch(e){output.textContent=e.message;}finally{button.disabled=false;}
    }
    function localProfileCommand(button,install){
        const panel=button.closest('[data-local-model-panel]'),key=panel?.querySelector('select')?.value;
        const context=Number(panel?.querySelector('[data-local-context]')?.value||4096);
        if(!Object.prototype.hasOwnProperty.call(localProfiles,key))return;
        if(![4096,8192,16384,32768].includes(context)||(key==='storytelling'&&context>8192)){const output=panel?.querySelector('[data-local-model-status]');if(output)output.textContent='Choose 4096 or 8192 for Stheno.';return;}
        return copy((install?'bash ~/storage/downloads/kobold-install-profiles.sh ':'bash ~/start-ellipsislm-kobold.sh ')+key+' '+context);
    }
    async function verifyLocalModel(signal){
        if(signal?.aborted)throw new DOMException('Aborted','AbortError');
        const ctrl=new AbortController(),cancel=()=>ctrl.abort();
        signal?.addEventListener('abort',cancel,{once:true});
        const timer=setTimeout(cancel,5000);
        const error=()=>Object.assign(new Error('EllipsisLM requires a supported local model: Qwen2.5 3B, Qwen3 4B Instruct 2507, or Stheno 8B v3.2 (Q4_K_M). Stop the old server and use the new model setup script.'),{name:'LocalModelRequired',diagnosticCode:'local-model-required'});
        try{
            const res=await localFetch(new URL('http://127.0.0.1:5001/v1/models'),'GET',null,ctrl.signal);
            if(!res.ok)throw error();
            const data=await res.json(),models=Array.isArray(data?.data)?data.data:[];
            if(models.length!==1||!isRequiredLocalModel(models[0]?.id))throw error();
            return models[0].id;
        }catch(e){if(signal?.aborted)throw new DOMException('Aborted','AbortError');throw error();}
        finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);}
    }
    const verified=new Set();
    const isFreeId=id=>typeof id==='string'&&/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:/-]*:free$/i.test(id)&&id.length<=180;
    const freeCatalog=async(signal)=>{
        // Catalogue access is only on explicit request. No API key needed.
        const res=await window.fetch('https://openrouter.ai/api/v1/models',{signal,redirect:'error'});
        if(!res.ok)throw Object.assign(new Error('Free model catalogue unavailable'),{httpStatus:res.status});
        const data=await res.json(),list=(Array.isArray(data.data)?data.data:[]).filter(m=>isFreeId(m.id)&&m.pricing&&['prompt','completion'].every(k=>m.pricing[k]!=null&&String(m.pricing[k]).trim()!==''&&Number(m.pricing[k])===0)&&Object.values(m.pricing).every(v=>v==null||(String(v).trim()!==''&&Number(v)===0))&&(!m.architecture?.output_modalities||m.architecture.output_modalities.includes('text')));
        verified.clear();for(const m of list)verified.add(m.id);
        return [...verified].sort();
    };
    const allows=model=>allowed.includes(model)||verified.has(model);
    const assertAllowed=(_settings,model,modality='text')=>{
        if(!allows(model) || !['text','vision'].includes(modality))
            throw new Error('Free-only Android edition: select a free text/vision model. No paid fallback.');
        if(modality==='vision' && model!=='openrouter/free')
            throw new Error('Use the Free Models Router for image understanding.');
    };
    const validBody=p=>{
        if(!p||!allows(p.model)||p.models||p.route||p.plugins||p.tools||p.tool_choice||p.response_format?.type==='image'
            ||(p.modalities&&(!Array.isArray(p.modalities)||p.modalities.some(x=>x!=='text')))
            ||p.audio||p.image_config||p.web_search_options||p.transforms||p.provider?.order||p.provider?.only||p.provider?.ignore||p.provider?.max_price&&Object.values(p.provider.max_price).some(v=>Number(v)!==0))
            throw new Error('This request is not a permitted free text or vision request.');
        return p;
    };
    // Guard every inference request, including imported settings and hidden desktop controls.
    window.fetch=async (input,init={})=>{
        const url=new URL(typeof input==='string'||input instanceof URL?String(input):input.url,window.location.href);
        const method=(init.method||(input instanceof Request?input.method:'GET')).toUpperCase();
        if(url.protocol==='http:' && ['localhost','127.0.0.1'].includes(url.hostname) && url.port==='5001'){
            const getPaths=['/v1/models','/api/v1/model','/api/extra/true_max_context_length','/api/v1/config/max_context_length'];
            const postPaths=['/v1/chat/completions','/api/extra/abort','/api/extra/tokencount'];
            if(url.search||url.hash||url.username||url.password||!(method==='GET'&&getPaths.includes(url.pathname)||method==='POST'&&postPaths.includes(url.pathname)))
                throw new Error('Only local KoboldCPP text inference and read-only model metadata are available.');
            if(method==='POST'&&url.pathname==='/v1/chat/completions'){
                const model=await verifyLocalModel(init.signal);
                const body=JSON.parse(init.body||'{}');
                if(!Array.isArray(body.messages)||!body.messages.length)
                    throw new Error('Invalid local text request.');
                return localFetch(url,method,JSON.stringify({...body,model}),init.signal);
            }
            return localFetch(url,method,init.body,init.signal);
        }
        if(url.protocol==='http:')throw new Error('Only HTTPS services and on-device KoboldCPP are permitted.');
        if(url.hostname==='openrouter.ai' && url.pathname.startsWith('/api/')){
            if(url.origin!=='https://openrouter.ai'||url.username||url.password)throw new Error('Unapproved OpenRouter origin.');
            if(method==='POST'){
                if(url.pathname!=='/api/v1/chat/completions')throw new Error('Paid or unsupported API blocked.');
                const body=typeof init.body==='string'?JSON.parse(init.body):null;
                validBody(body);
                return originalFetch(input,{...init,redirect:'error'});
            }
            if(method!=='GET'||!['/api/v1/models','/api/v1/key','/api/v1/auth/key'].includes(url.pathname))
                throw new Error('Unsupported OpenRouter API blocked.');
        } else if (['generativelanguage.googleapis.com','api.openai.com','nano-gpt.com','gen.pollinations.ai'].includes(url.hostname)) {
            throw new Error('Paid-capable service is disabled in this free edition.');
        } else if (url.hostname==='image.pollinations.ai') {
            if(method!=='GET'||!url.pathname.startsWith('/prompt/')||url.searchParams.has('key')||url.searchParams.has('model'))
                throw new Error('Only the no-account Pollinations Classic endpoint is permitted.');
        } else if(!['GET','HEAD'].includes(method)) {
            throw new Error('Unsupported network write blocked in this edition.');
        }
        // Never forward external authorization headers to an unapproved host.
        const headers=new Headers(init.headers||(input instanceof Request?input.headers:undefined));
        if(headers.has('Authorization')&&url.hostname!=='openrouter.ai')throw new Error('Unknown credential destination.');
        return originalFetch(input,url.hostname==='openrouter.ai'?{...init,redirect:'error'}:init);
    };
    function external(url) {
        if(native) return call('external',{url}).catch(e=>alert(e.message));
        window.open(url,'_blank','noopener,noreferrer');
    }
    function connect() {
        external('https://openrouter.ai/keys');
    }
    async function copy(text) {
        if(native) await call('copy',{text});
        else await navigator.clipboard.writeText(text);
        alert('Copied. Paste into Termux.');
    }
    let exportBusy=false;
    async function saveAnchor(anchor) {
        if(exportBusy){alert('Another file save is in progress.');return;}
        exportBusy=true;
        try{
            const response=await originalFetch(anchor.href);
            const blob=await response.blob();
            if(blob.size>128*1024*1024)throw new Error('This file is larger than the 128 MB mobile export limit.');
            await call('saveStart');
            for(let pos=0;pos<blob.size;pos+=192000){
                const bytes=new Uint8Array(await blob.slice(pos,pos+192000).arrayBuffer());
                let bin='';for(let i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode(...bytes.subarray(i,i+8192));
                await call('saveChunk',{data:btoa(bin)});
            }
            await call('saveFinish',{name:anchor.download||'EllipsisLM-backup.zip',mime:blob.type||'application/octet-stream'});
        }catch(e){await call('saveCancel').catch(()=>{});if(e.message!=='Save canceled.')alert(e.message);}
        finally{exportBusy=false;}
    }
    if(native){
        const originalClick=HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click=function(){
            if(this.hasAttribute('download')&&/^(blob:|data:)/.test(this.href)){saveAnchor(this);return;}
            originalClick.call(this);
        };
        document.addEventListener('click',e=>{
            const a=e.target.closest?.('a[href]');if(!a)return;
            if(a.hasAttribute('download')&&/^(blob:|data:)/.test(a.href)){e.preventDefault();saveAnchor(a);}
            else if(a.target==='_blank'&&a.href.startsWith('https://')){e.preventDefault();external(a.href);}
        },true);
    }
    async function downloadInstaller() {
        const a=document.createElement('a');
        const response=await originalFetch('./kobold-install.sh');
        const blob=new Blob([await response.text()],{type:'text/plain'});
        a.href=URL.createObjectURL(blob); a.download='kobold-install-profiles.sh';
        if(native) await saveAnchor(a); else a.click();
        URL.revokeObjectURL(a.href);
    }
    async function speak(text){await call('speak',{text:String(text)});}
    function stopSpeech(){return call('stopSpeech').catch(()=>{});}
    function makeAmbient(ctx, mood) {
        // Original procedural 24-second instrumental pad, not a cloud music model.
        const duration=24,sr=22050,n=duration*sr,buf=ctx.createBuffer(1,n,sr),out=buf.getChannelData(0);
        const minor=/danger|dark|fear|fight|storm|battle|horror|sad|threat|night/i.test(mood);
        const notes=minor?[110,130.8128,164.8138,220]:[110,138.5913,164.8138,220];
        for(let i=0;i<n;i++){
            const t=i/sr;
            const envelope=Math.min(1,t/1.5,(duration-t)/1.5);
            let value=0;
            for(let k=0;k<notes.length;k++){
                const slow=.65+.35*Math.sin(2*Math.PI*t/(8+k*2)+k);
                value+=.035*slow*Math.sin(2*Math.PI*notes[k]*t+k*.4);
                value+=.006*Math.sin(2*Math.PI*notes[k]*2*t);
            }
            out[i]=value*envelope;
        }
        return buf;
    }
    function sanitizeBackup(obj){
        const result=JSON.parse(JSON.stringify(obj));
        function walk(o){if(!o||typeof o!=='object')return;for(const k of Object.keys(o)){
            if(/^(?:openRouterKey|geminiApiKey|nanoGPTKey|customApiKey|visionBridgeOpenRouterKey|imageGenOpenRouterKey|imageGenNanoGPTKey)$/i.test(k))o[k]='';
            else walk(o[k]);
        }}
        walk(result);return result;
    }
    window.EllipsisFreeModels=Object.freeze({models:allowed,assertAllowed,connect,freeCatalog});
    window.AndroidFree=Object.freeze({call,copy,external,speak,stopSpeech,makeAmbient,sanitizeBackup,validBody,downloadInstaller,verifyLocalModel,isRequiredLocalModel,localProfiles,localModelProfile,checkLocalProfile,localProfileCommand,applyLocalContext});
    window.EllipsisInstall=Object.freeze({install:()=>alert('EllipsisLM is already installed as an Android app.')});
})();
