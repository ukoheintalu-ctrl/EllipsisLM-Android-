"""Apply the Android-only reader and discovery enhancements to the bundled upstream HTML."""
import sys
from pathlib import Path
p=Path(sys.argv[1])
s=p.read_text(encoding='utf-8')
if '<script src="./mobile-edition.js"></script>' in s:
    print('Mobile edition already installed')
    sys.exit(0)

def sub(a,b):
    global s
    if a not in s: raise RuntimeError('Missing mobile patch anchor: '+a[:120])
    s=s.replace(a,b,1)

def section(a,b,fn):
    global s
    start=s.index(a); end=s.index(b,start+len(a))
    s=s[:start]+fn(s[start:end])+s[end:]

sub('<script src="./android-free.js"></script>', '<script src="./android-free.js"></script>\n    <script src="./mobile-edition.js"></script>')
sub('</head>', '''<style id="mobile-optimization-css">
#character-hub-modal>div:nth-child(2){width:100%;height:100%;max-width:980px;max-height:100dvh;border-radius:0;backdrop-filter:none;background:#111827}
#hub-results-grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr))!important;grid-auto-rows:auto!important;align-content:start;padding:12px!important;gap:12px!important}
.mobile-discovery-card{border:1px solid #374151;background:#1f2937;border-radius:14px;padding:14px;min-width:0;display:flex;flex-direction:column;gap:12px;contain:layout paint}
.mobile-discovery-header{display:flex;gap:12px;align-items:flex-start;min-width:0;text-align:left;width:100%;color:#f3f4f6}
.mobile-discovery-thumb{width:72px;height:84px;object-fit:cover;flex-shrink:0;border-radius:9px;background:#374151}
.mobile-discovery-title{font-size:17px;font-weight:700;line-height:1.3;overflow-wrap:anywhere}
.mobile-discovery-summary{font-size:13px;color:#cbd5e1;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.mobile-discovery-actions{display:flex;gap:8px;align-items:center;margin-top:auto}
.mobile-discovery-actions button,.mobile-discovery-detail button{min-height:44px;border-radius:9px;padding:9px 13px;font-size:14px;font-weight:600}
.mobile-quick-read{flex:1;background:#6366f1;color:white}
.mobile-secondary{background:#374151;color:#e5e7eb}
.mobile-discovery-detail{height:100%;overflow:auto;padding:16px;color:#f3f4f6;overscroll-behavior:contain}
.mobile-discovery-detail section{white-space:pre-wrap;overflow-wrap:anywhere;margin:16px 0;font-size:15px;line-height:1.55;color:#d1d5db}
.mobile-discovery-detail h3{font-weight:700;color:white;margin-bottom:5px}
#chat-window{overscroll-behavior-y:contain}
@media(max-width:600px){
#character-hub-modal>div:nth-child(2)>div:first-child{padding:10px;gap:8px}
#character-hub-modal>div:nth-child(2)>div:first-child>div:nth-child(2){display:flex;width:100%;gap:6px;flex-wrap:wrap}
#hub-source-select,#hub-sort-select{flex:1;min-width:110px;min-height:44px}
#character-hub-modal #hub-search-input{width:100%;min-height:44px}
#character-hub-modal>div:nth-child(2)>div:first-child>div:nth-child(2)>div.relative{flex:1;min-width:150px}
#character-hub-modal button{min-height:44px}
.modal-overlay{backdrop-filter:none!important}
}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{scroll-behavior:auto!important;animation-duration:0.01ms!important;transition-duration:0.01ms!important}}
</style></head>''')
sub('>Character Hub</h2>','>Discover stories</h2>')
sub('<option value="chub">Chub.ai</option>','<option value="local" selected>Offline stories</option>\n                        <option value="chub">Chub.ai</option>')
sub('placeholder="Search characters..."','placeholder="Search stories..."')
sub('Search for characters to get started.','Choose a story to begin.')
sub('<div id="koboldcpp-settings">','''<div id="koboldcpp-settings"><div class="my-3 p-3 rounded-lg bg-gray-800 border border-gray-700 space-y-2">
<label for="mobile-performance" class="block text-sm font-bold text-white">Phone performance</label>
<select id="mobile-performance" class="w-full bg-gray-900 rounded p-3 text-white" onchange="MobileEdition.setProfile(this.value)">
<option value="fast">Fast reading — up to 256 tokens</option><option value="balanced">Balanced — up to 512 tokens</option><option value="full">Full engine — original agents and settings</option>
</select><p class="text-xs text-gray-400">Fast and Balanced stream short replies and pause automatic AI agents. All saved lore remains available. Full restores the original behavior.</p></div>''')
sub('const mobileSettings = this.data.globalSettings;', '''const mobileSettings = this.data.globalSettings;
                if (!['fast','balanced','full'].includes(mobileSettings.mobilePerformance)) mobileSettings.mobilePerformance='fast';
                const mobilePerformance=document.getElementById('mobile-performance');
                if(mobilePerformance)mobilePerformance.value=mobileSettings.mobilePerformance;''')
sub("if (state.gameState && state.enableJournal !== false) {", "if (state.gameState && state.enableJournal !== false && !MobileEdition.isFast(state)) {")
sub('const smartHistory = this._getSmartHistorySlice(history, 8000, charToActId);', '''const smartHistory = MobileEdition.isFast(state)
                    ? history.filter(m=>m && (!m.exclusive_to_char_id || m.exclusive_to_char_id===charToActId)).slice(-12)
                    : this._getSmartHistorySlice(history, 8000, charToActId);''')
sub("static_entries: (state.static_entries || []).map(l =>", "static_entries: MobileEdition.isFast(state) ? '' : (state.static_entries || []).map(l =>")
# Bypass all desktop prompt templates in fast mode, not just the default template.
sub("if (state.apiProvider === 'koboldcpp') {\n                    result = this.buildKoboldTemplatedPrompt(components, replacer);", """if (MobileEdition.isFast(state)) {
                    result = MobileEdition.compactPrompt(components,replacer,state);
                } else if (state.apiProvider === 'koboldcpp') {
                    result = this.buildKoboldTemplatedPrompt(components, replacer);""")
section('            async callKoboldCPP(', '            async call', lambda t:t.replace('const samplers = UTILITY.resolveSamplerConfig({ ...extraOpts, isJson }, state);','const samplers = UTILITY.resolveSamplerConfig({ ...extraOpts, isJson }, state);\n                if (!isStructured && MobileEdition.isFast(state)) samplers.max_tokens=Math.min(samplers.max_tokens,MobileEdition.limits(state).tokens);',1))
sub('if (pool.length === 0) return null;\n                if (pool.length === 1', 'if (pool.length === 0) return null;\n                if (MobileEdition.isFast(state)) return MobileEdition.chooseSpeaker(pool,state.chat_history);\n                if (pool.length === 1')
assert s.count("state.swarmMode && typeof SwarmOrchestrator !== 'undefined'") >= 3
s=s.replace("state.swarmMode && typeof SwarmOrchestrator !== 'undefined'","state.swarmMode && !MobileEdition.isFast(state) && typeof SwarmOrchestrator !== 'undefined'")
sub('async checkEventMaster(force = false) {\n                const state = ReactiveStore.state;', 'async checkEventMaster(force = false) {\n                const state = ReactiveStore.state;\n                if (!force && MobileEdition.isFast(state)) return;')
sub('const state = ReactiveStore.state;\n                // Guard: Probability Check','const state = ReactiveStore.state;\n                if (MobileEdition.isFast(state)) return null;\n                // Guard: Probability Check')
sub('async triggerAutoKnowledgeUpdates() {\n                const state = ReactiveStore.state;', 'async triggerAutoKnowledgeUpdates() {\n                const state = ReactiveStore.state;\n                if (MobileEdition.isFast(state)) return;')
sub('maybeGenerateResponseOptions() {\n                const state = ReactiveStore.state;', 'maybeGenerateResponseOptions() {\n                const state = ReactiveStore.state;\n                if (MobileEdition.isFast(state)) return false;')
sub('if (state.enableAnalysis === false) {','if (state.enableAnalysis === false || MobileEdition.isFast(state)) {')
s=s.replace('if (state.enableLivingPersona) {','if (state.enableLivingPersona && !MobileEdition.isFast(state)) {')
sub('const textGenPromise = APIService.callAI(prompt, false, this.RUNTIME.activeRequestAbortController.signal, { returnMeta: true });','const textGenPromise = APIService.callAI(prompt, false, this.RUNTIME.activeRequestAbortController.signal, { returnMeta: true, onToken: MobileEdition.isFast(state) ? MobileEdition.preview(targetMessageIndex) : null });')
# Keep rendering fully escaped; visible buttons need no hover or click-bubbling workaround.
section('            HubCharacterCard(char, source) {','            HubCharacterDetail(char, details) {',lambda t:'''            HubCharacterCard(char, source) {
                const esc=MobileEdition.esc, val=esc(JSON.stringify({id:char.id,source}));
                const image=MobileEdition.imageUrl(char.avatarUrl);
                return `<article class="mobile-discovery-card">
                    <button class="mobile-discovery-header" data-action="view-hub-details" data-action-val='${val}'>
                        ${image?`<img class="mobile-discovery-thumb" loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(image)}" alt="">`:''}
                        <div style="min-width:0"><div class="mobile-discovery-title">${esc(char.name)}</div>
                        ${char.genre?`<div class="text-xs text-indigo-300">${esc(char.genre)}</div>`:''}
                        <div class="mobile-discovery-summary">${esc(String(char.tagline||'').slice(0,350))}</div></div>
                    </button>
                    <div class="mobile-discovery-actions"><button class="mobile-quick-read" data-action="quick-import-hub" data-action-val='${val}'>Quick import &amp; read</button>
                    <button class="mobile-secondary" data-action="import-hub-character" data-action-val='${val}' aria-label="Save to library">Save</button></div>
                    </article>`;
            },
            
''')
# Replace detail component only, preserving next component and legacy callers.
section('            HubCharacterDetail(char, details) {','            ResponseOptions(options) {',lambda t:'''            HubCharacterDetail(char, details) {
                const esc=MobileEdition.esc, val=esc(JSON.stringify({id:char.id,source:details.source||HubController.state.source}));
                const fields=[['Description',details.persona],['World & scenario',details.scenario],['Opening',details.firstMsg],['Instructions',details.systemPrompt],['Example dialogue',details.exampleDialogue],['Additional instructions',details.postHistoryInstructions]];
                return `<div class="mobile-discovery-detail">
                    <div class="flex items-center justify-between gap-3"><h2 class="text-xl font-bold">${esc(char.name)}</h2><button class="mobile-secondary" data-action="close-hub-details">Back</button></div>
                    <p class="text-sm text-gray-400 my-3">${esc(char.tagline||'')}</p>
                    <div class="mobile-discovery-actions"><button class="mobile-quick-read" data-action="quick-import-hub" data-action-val='${val}'>Quick import &amp; read</button><button class="mobile-secondary" data-action="import-hub-character" data-action-val='${val}'>Save</button></div>
                    ${fields.filter(x=>x[1]).map(([title,value])=>`<section><h3>${esc(title)}</h3>${esc(value)}</section>`).join('')}
                    </div>`;
            },
            
''')
section('        const HubController = {','        const LibraryController = {',lambda t:t.replace("source: 'chub'","source: 'local'",1))
section('            openHub() {','            async promptImportLink()',lambda t:'''            openHub() {
                AppController.closeModal('story-library-modal');
                AppController.openModal('character-hub-modal');
                this.closeDetails();
                const select=document.getElementById('hub-source-select');if(select)select.value=this.state.source;
                if(!this.state.results.length)this.search();else this.renderResults();
            },

''')
sub("                try {\n                    let details = { source };","""                if(source==='local'){
                    const d=MobileEdition.localCard(char);
                    overlay.innerHTML=UIComponents.HubCharacterDetail(char,{source,persona:d.description,scenario:d.scenario,firstMsg:d.first_mes,systemPrompt:d.system_prompt});
                    return;
                }
                try {
                    let details = { source };""")
section('            async search() {','            renderResults() {',lambda t:t.replace('                const input = document.getElementById(\'hub-search-input\');','                if(this.state.isLoading || this._importBusy)return;\n                const input = document.getElementById(\'hub-search-input\');',1).replace('                if (!this.state.query) return;','',1).replace('                this.state.isLoading = true;','''                this.state.searchError=null;
                if(this.state.source==='local'){this.state.results=MobileEdition.offlineResults(this.state.query,this.state.sort);this.renderResults();return;}
                if(!this.state.query)this.state.query='fantasy';
                const cacheKey=[this.state.source,this.state.sort,this.state.query].join('|');
                const cached=MobileEdition.cache.get(cacheKey);
                if(cached && Date.now()-cached.at<300000){this.state.results=cached.results;this.renderResults();return;}
                this.state.isLoading = true;
                if(sourceSelect)sourceSelect.disabled=true;if(sortSelect)sortSelect.disabled=true;''',1).replace('const res = await fetch(`https://api.chub.ai/search?search=${encodeURIComponent(this.state.query)}&first=50${sortParam}`);\n                        if (!res.ok) throw new Error(`Chub API returned ${res.status}: ${res.statusText}`);\n\n                        const data = await res.json();','const data = await MobileEdition.json(`https://api.chub.ai/search?search=${encodeURIComponent(this.state.query)}&first=24${sortParam}`);',1).replace('&limit=50&query=','&limit=24&query=',1).replace('                    }\n                } catch (e) {','''                    }
                    this.state.results=this.state.results.slice(0,24);
                    if(MobileEdition.cache.size>=16)MobileEdition.cache.delete(MobileEdition.cache.keys().next().value);
                    MobileEdition.cache.set(cacheKey,{at:Date.now(),results:this.state.results});
                } catch (e) {''',1).replace('                    this.state.isLoading = false;','                    this.state.isLoading = false;\n                    if(sourceSelect)sourceSelect.disabled=false;if(sortSelect)sortSelect.disabled=false;',1))
# Use direct native public API for Wyvern search, no third-party proxy.
section('                        const apiUrl = `https://api.wyvern.chat/characters/public?page=1&limit=24','                        const characters = data?.characters || [];',lambda t:t[:t.index('\n')]+ '\n                        const data=await MobileEdition.json(apiUrl);\n')
sub('${this.state.searchError}\n','${MobileEdition.esc(this.state.searchError)}\n')
sub("            async importCharacter(valStr) {","""            async importCharacter(valStr,quick=false) {
                if(this._importBusy)return;
                this._importBusy=true;
                this.mobileQuickImport=quick;
                try { await this._importCharacterImpl(valStr,quick); }
                finally{this._importBusy=false;this.mobileQuickImport=false;}
            },
            async _importCharacterImpl(valStr,quick) {""")
section('            async _importCharacterImpl(','            async _saveImportedStory(',lambda t:t.replace("                    if (source === 'chub') {","""                    if (quick && typeof ReactiveStore!=='undefined') await ReactiveStore.forceSave();
                    if (source==='local') {
                        await this._saveImportedStory(MobileEdition.fromV2(MobileEdition.localCard(char),char.name),null);
                    } else if(source==='chub' && quick){
                        await this._saveImportedStory(await MobileEdition.chubStory(char),null);
                    } else if (source === 'chub') {""",1).replace('if (avatarUrl) {','if (avatarUrl && !quick) {').replace('if (secAvatarUrl) {','if (secAvatarUrl && !quick) {'))
sub('async _saveImportedStory(newStory, imageBlob) {\n                const library', '''async _saveImportedStory(newStory, imageBlob) {
                const quick=!!this.mobileQuickImport;
                newStory=MobileEdition.prepareStory(newStory);
                if(quick){
                    imageBlob=null;
                    for(const c of newStory.characters||[])if(!c.image_id)c.image_url='';
                }
                const library''')
section('            async _saveImportedStory(', '            _convertWyvernToStory(',lambda t:t.replace('                StateManager.saveLibrary();\n                UIManager.renderLibraryInterface();','''                StateManager.saveLibrary();
                if(quick){
                    AppController.closeModal('character-hub-modal');
                    UIManager.showNotification('Story ready — opening reader.');
                    await LibraryController.handleQuickPlay(newStory.id);
                    return;
                }
                UIManager.renderLibraryInterface();''',1))
sub("ActionHandler.register('import-hub-character', (ds, val) => HubController.importCharacter(val));","""ActionHandler.register('import-hub-character', (ds, val) => HubController.importCharacter(val));
                ActionHandler.register('quick-import-hub', (ds, val) => HubController.importCharacter(val,true));""")
assert "ActionHandler.register('close-hub-details'" in s
assert 'samplers.max_tokens=Math.min' in s
p.write_text(s,encoding='utf-8')
print('PASS: Android reader optimization and quick import patches installed')
