#!/usr/bin/env python3
from pathlib import Path
import sys
p=Path(sys.argv[1]); s=p.read_text()
def replace(a,b,n=None):
 global s
 c=s.count(a)
 if not c or (n is not None and c!=n): raise RuntimeError(f'expected {n or "at least one"}, found {c}: {a[:130]}')
 s=s.replace(a,b)
def method(name, fn, end=None):
 global s
 start=s.index('            '+name)
 stop=s.index(end,start+1) if end else s.index('\n            },',start)+len('\n            },')
 part=s[start:stop]
 s=s[:start]+fn(part)+s[stop:]
def r(t,a,b):
 if a not in t: raise RuntimeError('missing method anchor '+a[:120])
 return t.replace(a,b)
replace('<script src="./reader-flow.js"></script>','<script src="./reader-flow.js"></script>\n    <script src="./mobile-agents.js"></script>',1)
replace('Fast and Balanced keep context compact and pause optional background agents. CYOA works when enabled in every profile. Longer passages take more time to generate.','Fast and Balanced keep context compact. Every enabled agent still runs. Local requests are queued; turn off optional agents for faster reading. Longer passages take more time.',1)
replace('state.swarmMode && !MobileEdition.isFast(state) &&','state.swarmMode &&',4)
replace('state.enableLivingPersona && !MobileEdition.isFast(state)','state.enableLivingPersona',2)
replace('if (!force && MobileEdition.isFast(state)) return;','',1)
replace('if (MobileEdition.isFast(state)) return null;','',1)
# Queue after option normalization; readiness happens inside serialized invocation.
replace("                if (StateManager.getState().apiProvider === 'koboldcpp') {\n                    await this.ensureKoboldBackendReady();\n                }\n                // Support calling", "                // Support calling",1)
replace('const state = StateManager.getState();\n\n                // Resolve prompt structure','''const state = StateManager.getState();
                if (state.apiProvider === 'koboldcpp') {
                    if (!options?.mobileSerialized) return MobileAgents.dispatch(this,prompt,isJson,signal,silent,options||{});
                    await this.ensureKoboldBackendReady();
                }

                // Resolve prompt structure''',1)
# Default settings and UI must agree.
method('getDefaultStorySettings()',lambda t:r(t,'enableAnalysis: true,','enableAnalysis: globals.default_enableAnalysis !== undefined ? globals.default_enableAnalysis : true,'))
replace('swarmMode: false, swarmNarrativeCapital:', 'swarmMode: StateManager.data.globalSettings.default_swarm_mode === true, swarmNarrativeCapital:')
replace('el.checked = globalSettings[globalKey] === true;', 'el.checked = MobileAgents.defaultToggle(globalSettings,globalKey);',1)
replace('statsToggle.checked = state.enableStats !== false;', 'statsToggle.checked = state.enableStats === true;',1)
replace("bindGlobalToggle('global-default-enable-journal-toggle', 'default_enableJournal');","bindGlobalToggle('global-default-enable-journal-toggle', 'default_enableJournal');\n                bindGlobalToggle('global-default-enable-text-mode-toggle', 'default_enableTextMode');",1)
anchor='''                    </div>
                </div>

                <!-- Generation Settings -->'''
replace(anchor,'''                        <label class="flex items-center justify-between bg-gray-900/30 p-4 rounded-lg border border-gray-700/50">
                            <span class="text-gray-200 font-medium">Enable Text Mode</span>
                            <input type="checkbox" id="global-default-enable-text-mode-toggle" class="w-5 h-5 accent-indigo-500">
                        </label>
'''+anchor,1)
method('async triggerAutoKnowledgeUpdates()',lambda t: '''            async triggerAutoKnowledgeUpdates() {
                try { await MobileAgents.periodicUpdate(this); }
                catch(e) { console.warn('Periodic agent update failed:', e); }
            },''')
# Knowledge and journal consume a shared public transcript snapshot.
for name,flag in [('checkAutoStaticKnowledge','knowledge'),('checkAutoJournal','journal')]:
 def edit(t,name=name,flag=flag):
  t=r(t,f'{name}()',f'{name}(transcriptOverride = null)')
  t=r(t,'const state = ReactiveStore.state;', 'const state = ReactiveStore.state;\n                const key=MobileAgents.key(state);')
  t=r(t,'if (state.messageCounter > 0 && state.messageCounter % 6 === 0)', 'if (transcriptOverride || (state.messageCounter > 0 && state.messageCounter % 6 === 0))')
  t=r(t,"history.filter(m => m.type === 'chat')","MobileAgents.publicMessages(history)")
  t=r(t,'chatMessages.slice(0, -1).slice(-6)','chatMessages.slice(-6)')
  t=r(t,'const transcript = recent.map','const transcript = transcriptOverride || recent.map')
  if flag=='knowledge':
   t=r(t,'await this._updateGlobalLore(transcript);',"if(MobileAgents.current(key,'knowledge')) await this._updateGlobalLore(transcript);")
   t=r(t,'await this._checkAndCondenseLore();',"// Local models keep existing lore intact; compact context selects relevant entries.\n                    if (!MobileEdition.isFast(state)&&MobileAgents.current(key,'knowledge')) await this._checkAndCondenseLore();")
  else:
   t=r(t,'APIService.callAI(promptText, false);',"APIService.callAI(promptText, false, null, true, {mobileAgent:'journal'});\n                        if(!MobileAgents.current(key,'journal'))return;")
  return t
 method('async '+name+'()',edit)
for name in ['_runBackgroundExtractions','_updateGlobalLore','_checkAndCondenseLore']:
 def edit(t,name=name):
  t=r(t,'const state = ReactiveStore.state;', 'const state = ReactiveStore.state;\n                const key=MobileAgents.key(state);\n                if(!MobileAgents.enabled(state,\'knowledge\'))return;')
  if name=='_runBackgroundExtractions':
   t=r(t,'ExtractorPrompt(transcript), false)','ExtractorPrompt(transcript), false, null, true, {mobileAgent:\'knowledge\'})')
   t=r(t,'MatrixPrompt(transcript), false)','MatrixPrompt(transcript), false, null, true, {mobileAgent:\'knowledge\'})')
   t=r(t,'// Update Timeline',"if(!MobileAgents.current(key,'knowledge'))return;\n                    // Update Timeline")
  else:
   t=r(t,'APIService.callAI(prompt, false);',"APIService.callAI(prompt, false, null, true, {mobileAgent:'knowledge'});\n                    if(!MobileAgents.current(key,'knowledge'))return;")
  return t
 method('async '+name+'(',edit)
# No cross-narrative or disabled persona edits; preserve original persona data.
method('async evaluateLivingPersona(',lambda t:r(r(t,'this._pendingEvolutions =','const key=MobileAgents.key();\n                if(!MobileAgents.current(key,\'persona\')||this._pendingEvolutions?.has(charId))return;\n                this._pendingEvolutions ='),'APIService.callAI(prompt, false);',"APIService.callAI(prompt, false, null, true, {mobileAgent:'persona'});\n                    if(!MobileAgents.current(key,'persona'))return;"))
# Independent analysis, stats, and inventory in one inference.
def analysis(t):
 t=r(t,'// 1. Check Toggle','const key=MobileAgents.key(state), flags=MobileAgents.flags(state);\n                // 1. Check independent toggles')
 t=r(t,'state.enableAnalysis === false || MobileEdition.isFast(state)','!flags.analysis && !flags.stats && !flags.journal')
 t=r(t,'state.enableStats !== false && state.character_stats','flags.stats && state.character_stats')
 t=r(t,'const hasLocations = validLocations.length > 0;','const hasLocations = flags.analysis && validLocations.length > 0;')
 t=r(t,'const formatRequirements = [','const formatRequirements = flags.analysis ? [')
 t=r(t,'];\n                    const taskLines = [','] : [];\n                    const taskLines = flags.analysis ? [')
 t=r(t,"output 'neutral'.`];","output 'neutral'.`] : [];")
 t=r(t,'const prompt = `You are an analysis engine.',"if(!taskLines.length)return null;\n                    const prompt = `You are an analysis engine.")
 t=r(t,'APIService.callAI(prompt, false);',"APIService.callAI(prompt, false, null, true, {mobileAgent:'turnAnalysis'});\n                    if(!MobileAgents.current(key,'turnAnalysis'))return null;")
 t=r(t,"if (data['Stats']", "if (flags.stats && MobileAgents.flags(MobileAgents.state()).stats && data['Stats']")
 t=r(t,'emotion,\n                        locationName:',"emotion:flags.analysis && MobileAgents.flags(MobileAgents.state()).analysis ? emotion : null,\n                        locationName:")
 t=r(t,'return {\n                        emotion: \'neutral\',\n                        locationName: null,\n                        stat_changes: [],\n                        inventory_changes: [],\n                        quest_changes: [],\n                        relationship_changes: []\n                    };','return null;')
 return t
method('async analyzeTurn(',analysis)
def apply(t):
 t=r(t,"if (analysis.locationName &&","if (state.enableAnalysis !== false && analysis.locationName &&")
 t=r(t,'state.worldMap.currentLocation.x','state.worldMap.currentLocation?.x')
 t=r(t,'state.worldMap.currentLocation.y','state.worldMap.currentLocation?.y')
 t=r(t,'setTimeout(() => WorldController.moveToLocation(target.coords.x, target.coords.y), 1500);','const key=MobileAgents.key(state);\n                        setTimeout(() => {if(MobileAgents.current(key,\'analysis\'))WorldController.moveToLocation(target.coords.x,target.coords.y);},1500);')
 t=r(t,'if (analysis.stat_changes &&','if (state.enableStats === true && analysis.stat_changes &&')
 t=r(t,'c.name.toLowerCase().includes(change.charName.toLowerCase())','c.name.toLowerCase() === change.charName.toLowerCase()')
 t=r(t,'if (!targetCharId) targetCharId = charId; // fallback','if (!targetCharId && !change.charName) targetCharId = charId;')
 return t
method('applyAnalysisResults(',apply)
# Capture target message immediately, not the most recent message after background latency.
replace('this.analyzeTurn(combinedTurnText, targetId).then(aiAnalysis => {\n                        const targetIndex = (targetMessageIndex !== null) ? targetMessageIndex : (state.chat_history.length - 1);','''const analysisKey=MobileAgents.key(state);
                    const targetIndex=(targetMessageIndex!==null)?targetMessageIndex:state.chat_history.length-1;
                    const analysisMessage=state.chat_history[targetIndex];
                    const analysisContent=analysisMessage?.content;
                    this.analyzeTurn(combinedTurnText, targetId).then(aiAnalysis => {
                        if(!aiAnalysis||!MobileAgents.current(analysisKey,'turnAnalysis')||state.chat_history[targetIndex]?.id!==analysisMessage?.id||state.chat_history[targetIndex]?.content!==analysisContent)return;''',1)
replace('this.analyzeTurn(lastProse, lastCharId).then(aiAnalysis => {','''const analysisKey=MobileAgents.key(state), analysisMessage=state.chat_history[lastIndex], analysisContent=analysisMessage?.content;
                        this.analyzeTurn(lastProse, lastCharId).then(aiAnalysis => {
                            if(!aiAnalysis||!MobileAgents.current(analysisKey,'turnAnalysis')||state.chat_history[lastIndex]?.id!==analysisMessage?.id||state.chat_history[lastIndex]?.content!==analysisContent)return;''',1)
replace("if (msg && msg.type === 'chat') {\n                                msg.emotion = aiAnalysis.emotion;","if (msg && msg.type === 'chat' && aiAnalysis.emotion && state.enableAnalysis !== false) {\n                                msg.emotion = aiAnalysis.emotion;",1)
replace('if (msg) {\n                            msg.emotion = aiAnalysis.emotion;', 'if (msg && aiAnalysis.emotion && state.enableAnalysis !== false) {\n                            msg.emotion = aiAnalysis.emotion;',1)
# Stats: initialize safely, retaining zero as a valid value. Local fallback only if invalid response.
def stats(t):
 t=r(t,'if (state.enableStats === false) return;','if (state.enableStats !== true) return;\n                const key=MobileAgents.key(state);\n                if(this._statsInitializing===key)return;')
 t=r(t,"console.log('[Stats] Initializing stats for'", "this._statsInitializing=key;\n                console.log('[Stats] Initializing stats for'")
 t=r(t,'APIService.callAI(prompt, true, null, true);','APIService.callAI(prompt, true, null, true,{mobileAgent:\'stats\'});\n                    if(!MobileAgents.current(key,\'stats\'))return;')
 t=r(t,'const data = UTILITY.extractAndParseJSON(response);','let data = UTILITY.extractAndParseJSON(response);\n                    if(!data?.characters||(!data.stats&&!data.stat_names)){data={stats:[{name:\'Health\',description:\'Physical condition\'},{name:\'Energy\',description:\'Available stamina\'}],characters:{}};}')
 t=r(t,'aiValues[i] || 50','Number.isFinite(Number(aiValues[i])) && aiValues[i] != null ? Number(aiValues[i]) : 50')
 # Math.min precedence is fine: ternary within second argument.
 t=r(t,"console.error('[Stats] Initialization failed:', e);\n                    }\n                }","console.error('[Stats] Initialization failed:', e);\n                    }\n                } finally {if(this._statsInitializing===key)this._statsInitializing=null;}")
 return t
method('async initializeStats()',stats)
# Text thread remains private to eligible character; do not send to wrong narrative when disabled.
method('async _generateReply(',lambda t:r(r(r(t,'const state = ReactiveStore.state;','const state = ReactiveStore.state;\n                const key=MobileAgents.key(state);\n                if(!MobileAgents.current(key,\'text\'))return;'),'APIService.callAI(prompt, false);',"APIService.callAI(prompt,false,null,true,{mobileAgent:'text'});\n                    if(!MobileAgents.current(key,'text'))return;"),"this._addDM(charId, charId, '(failed to send", "if(MobileAgents.current(key,'text'))this._addDM(charId, charId, '(failed to send"))
replace('state[key] = e.target.checked;\n                        if (typeof ReactiveStore.forceSave', "state[key] = e.target.checked;\n                        if(key==='enableTextMode'&&!state[key]&&TextModeController.isActive())TextModeController.close();\n                        if (typeof ReactiveStore.forceSave")
# Do not include private texts in unrelated characters' prompts; the recipient may recall own messages.
replace('history.filter(m=>m && (!m.exclusive_to_char_id || m.exclusive_to_char_id===charToActId)).slice(-12)','history.filter(m=>m && (!m.exclusive_to_char_id || m.exclusive_to_char_id===charToActId) && (m.type!==\'dm\'||isDirectMessage)).slice(-12)',1)
replace('const history = historyOverride || state.chat_history || [];\n                const smartHistory', "const history = (historyOverride || state.chat_history || []).filter(m=>m&&(m.type!=='dm'||isDirectMessage));\n                const smartHistory",1)
# Raw inspector caches actual guided story prompt and discards stale narrative caches.
replace('prompt: prompt, // The actual string','prompt: state.apiProvider===\'koboldcpp\' ? ReaderFlow.guidance(prompt,state,ReaderFlow.storyBudget(state)) : prompt,\n                        narrativeId: state.narrativeId, // Actual story prompt',1)
replace('if (runtime && runtime.lastPromptDetails) {','if (runtime && runtime.lastPromptDetails && (!runtime.lastPromptDetails.narrativeId || runtime.lastPromptDetails.narrativeId===StateManager.getState().narrativeId)) {',1)
p.write_text(s)
m=p.parent/'mobile-edition.js'; a=m.read_text()
a=a.replace("value === 'full' ? 'Full story agents restored.' : 'Mobile reading mode enabled.'","'Performance profile applied. Enabled agents remain active.'")
anchor="        let remaining=Math.max(0,l.chars-p.length-history.length-anchor.length-100);"
assert anchor in a
a=a.replace(anchor,'''        if(typeof MobileAgents!=='undefined'){
            const ex=MobileAgents.examples(state,c), journal=MobileAgents.journalContext(state);
            if(ex)p+='\\n\\n## EXAMPLE DIALOGUE\\n'+cut(ex,Math.floor(l.chars*.07));
            if(journal)p+='\\n\\n## JOURNAL & INVENTORY\\n'+cut(journal,Math.floor(l.chars*.10));
        }
'''+anchor)
m.write_text(a)
m=p.parent/'reader-flow.js'; a=m.read_text(); assert 'max_tokens:192,skipCharacterStops:true,readerAuxiliary:true,timeoutMs:45000' in a
m.write_text(a.replace('max_tokens:192,skipCharacterStops:true,readerAuxiliary:true,timeoutMs:45000',"max_tokens:192,skipCharacterStops:true,readerAuxiliary:true,timeoutMs:90000,mobileAgent:'choices'"))
# Final UI/context and Director integration fixes.
s=p.read_text()
replace('limit = 18432;\n                    providerName = \'KoboldCPP\';','limit = Math.max(1024,Number(state.koboldcpp_context_size)||4096);\n                    providerName = \'KoboldCPP\';',1)
replace('const replacer = PromptBuilder._getReplacer(components.charToAct);\n\n                // 1. Model Instructions','''const replacer = PromptBuilder._getReplacer(components.charToAct);
                if(MobileEdition.isFast(state)){
                    const input=ReaderFlow.guidance(MobileEdition.compactPrompt(components,replacer,state),state,ReaderFlow.storyBudget(state));
                    const raw=UTILITY.resolvePromptText(input);
                    const sections={system:'',lore:'',cast:'',context:'',history:''};
                    let bucket='system';
                    for(const line of raw.split('\\n')){
                        if(line.startsWith('## ')){
                            const heading=line.slice(3);
                            bucket=heading==='WORLD LORE'?'lore':heading==='CAST'?'cast':heading==='RECENT STORY'?'history':['LOCATION','STATS','JOURNAL & INVENTORY'].includes(heading)?'context':'system';
                        }
                        sections[bucket]+=line+'\\n';
                    }
                    const vals=Object.values(sections).map(v=>[UTILITY.estimateTokens(v),v.length]);
                    const used=vals.reduce((a,v)=>a+v[0],0);
                    this._updateVisualizerUI(...vals[0],...vals[1],0,0,...vals[2],...vals[3],...vals[4],Math.max(0,limit-used),limit,providerName+' estimate',components.prunedCount||0);
                    return;
                }

                // 1. Model Instructions''',1)
method('buildSwarmCharacterResponsePrompt(',lambda t:r(r(t,'this._getSmartHistorySlice(state.chat_history || [], 2000, char.id)',"this._getSmartHistorySlice((state.chat_history||[]).filter(m=>m.type!=='dm'), 2000, char.id)"),'// 9. USER DIRECTIVE (END FOR PRIORITY)', '''const journal=MobileAgents.journalContext(state), stats=this._buildStatsContext(state), examples=MobileAgents.examples(state,{charToAct:char});
                if(journal)prompt+="### JOURNAL & INVENTORY\\n"+journal.slice(0,850)+"\\n\\n";
                if(stats)prompt+="### STATS\\n"+stats.slice(0,600)+"\\n\\n";
                if(examples)prompt+="### EXAMPLE DIALOGUE\\n"+examples.slice(0,500)+"\\n\\n";
                // 9. USER DIRECTIVE (END FOR PRIORITY)'''))
method('async _runAgentScratchpad(',lambda t:r(t,'APIService.callAI(prompt, false, signal);',"APIService.callAI(prompt, false, signal, false,{mobileAgent:'director'});"))
method('async direct(',lambda t:r(t,'APIService.callAI(prompt, false, signal);',"APIService.callAI(prompt, false, signal, false,{mobileAgent:'director'});"))
# Narrator bypass also uses sentence completion, actual prompt capture for Director.
replace('const genResult = await APIService.callAI(prompt, false, signal, { returnMeta: true });','const genResult = await ReaderFlow.completeTurn(prompt, state, signal, {returnMeta:true});',1)
replace('prompt: prompt,\n                    model: state.apiProvider,\n                    charId: char.id,','prompt: state.apiProvider===\'koboldcpp\' ? ReaderFlow.guidance(prompt,state,ReaderFlow.storyBudget(state)) : prompt,\n                    narrativeId: state.narrativeId,\n                    model: state.apiProvider,\n                    charId: char.id,',1)
replace('prompt: prompt,\n                        model: state.apiProvider,\n                        charId: primarySpeaker.id,','prompt: state.apiProvider===\'koboldcpp\' ? ReaderFlow.guidance(prompt,state,ReaderFlow.storyBudget(state)) : prompt,\n                        narrativeId: state.narrativeId,\n                        model: state.apiProvider,\n                        charId: primarySpeaker.id,',1)
replace("this.analyzeTurn(lastProse, lastCharId).then", "this.analyzeTurn(userMessage ? 'User: '+userMessage+'\\n'+lastProse : lastProse, lastCharId).then",1)
replace('state.enableStats === false || !state.character_stats','state.enableStats !== true || !state.character_stats',1)
replace('statsToggle.checked = state.enableStats === true; // Default true','statsToggle.checked = state.enableStats === true; // Default false',1)
# Preserve selected features as they were when the analysis prompt was built.
method('async analyzeTurn(',lambda t:r(r(r(t,"if (state.enableJournal !== false && data['Inventory']", "if (flags.journal && state.enableJournal !== false && data['Inventory']"),"if (state.enableJournal !== false && data['Quests']", "if (flags.journal && state.enableJournal !== false && data['Quests']"),"if (state.enableJournal !== false && data['Relationships']", "if (flags.journal && state.enableJournal !== false && data['Relationships']"))
# Use the already cleaned model-generated scene for analysis and persistence.
# Limit source inputs for the smallest mobile models without erasing any stored lore.
method('async _updateGlobalLore(',lambda t:r(t,".join('\\n\\n') || \"No existing knowledge.\";",".join('\\n\\n').slice(0,MobileEdition.isFast(state)?1800:50000) || \"No existing knowledge.\";"))
method('async initializeStats(',lambda t:r(t,".map(e => `${e.title}: ${e.content}`).join('\\n');",".map(e => `${e.title}: ${e.content}`).join('\\n').slice(0,MobileEdition.isFast(state)?1600:50000);"))
method('buildLivingPersonaPrompt(',lambda t:r(t,"const basePersona = char.description;", "const basePersona = state.evolved_characters?.[characterId] || char.description;"))
p.write_text(s)
m=p.parent/'mobile-edition.js'; a=m.read_text().replace('Math.floor(l.chars*.43)','Math.floor(l.chars*.31)');m.write_text(a)
