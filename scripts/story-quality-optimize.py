#!/usr/bin/env python3
from pathlib import Path
import sys
p=Path(sys.argv[1]);s=p.read_text(encoding='utf-8')
def rep(a,b,n=1):
    global s
    if s.count(a)!=n: raise RuntimeError(f'Expected {n} matches: {a[:100]!r}; found {s.count(a)}')
    s=s.replace(a,b)
rep('<script src="./story-memory.js"></script>', '<script src="./story-quality.js"></script>\n    <script src="./story-memory.js"></script>')
# Wrap the entire default prompt collection (all published customizable templates).
start=s.index('            getHardcodedSystemPrompts() {')
end=s.index('            getDefaultSystemPrompts() {',start)
section=s[start:end]
assert section.count('return {')==1
section=section.replace('return {','return StoryQuality.applyDefaults({',1)
i=section.rfind('                };');assert i>=0
section=section[:i]+section[i:].replace('                };','                });',1)
s=s[:start]+section+s[end:]
rep('result.system_prompt = globals.default_system_prompt;', 'result.system_prompt = StoryQuality.system(globals.default_system_prompt);')
rep('result[key] = globals[key];', "result[key] = StoryQuality.upgrade(key,globals[key]);")
# The event slot holds a generated one-time instruction, not the generic event-master role.
rep("event_master_prompt: isDirectMessage ? '' : replacer(state.event_master_prompt || ''),","event_master_prompt: isDirectMessage || state.event_master_prompt===UTILITY.getHardcodedSystemPrompts().event_master_prompt || state.event_master_prompt===StoryQuality.originalDefaults?.event_master_prompt ? '' : replacer(state.event_master_prompt || ''),")
# The story prompt must not let a map invented before the story overwrite narrative truth.
start=s.index("                let locationContext = '';",s.index('            getPromptComponents('))
end=s.index('                return {',start)
# preserve computation of stats and history after the legacy location construction
# find end of the map block, before the next top-level const or let.
chunk=s[start:end]
print(chunk[-800:][:120])
# use exact mark following map context
marker='                // '
lines=chunk.splitlines(keepends=True)
depth=0;begin=False;close=None
for i,line in enumerate(lines):
    if i==0:continue
    if line.startswith('                if (state.worldMap'):
        begin=True
    if begin and line.startswith('                }') and not line.startswith('                } else'):
        close=i;break
assert close is not None
s=s[:start]+"                const locationContext = StoryQuality.mapGrounding(state);\n"+''.join(lines[close+1:])+s[end:]
# The app's adjacent map path used a very long atmospheric XML example with
# copied placeholder names. Compact it for local inference.
rep('            buildAdjacentLocationsPrompt(story, emptyCoords, state) {\n', '''            buildAdjacentLocationsPrompt(story, emptyCoords, state) {
                if (state.apiProvider==='koboldcpp' || !story?.prompt_adjacent_locations_gen) return StoryQuality.mapPrompt(state,emptyCoords);
''')
# Location NPCs are also provisional, and must not automatically join the cast.
rep('if (currentLoc && currentLoc.characters) {','if (currentLoc && currentLoc.characters && StoryQuality.confirmedLocation(currentLoc,this.state)) {')
# Local full-map creation generates a grounded starting tile and leaves other
# coordinates empty for exploration rather than fabricating 64 places.
rep("            async generateMapGrid(contextObj = {}, onProgress = null) {\n                const state = (typeof StateManager !== 'undefined' && StateManager.getState) ? (StateManager.getState() || {}) : {};","""            async generateMapGrid(contextObj = {}, onProgress = null) {
                const state = (typeof StateManager !== 'undefined' && StateManager.getState) ? (StateManager.getState() || {}) : {};
                if(state.apiProvider==='koboldcpp'){
                    const grid=UTILITY.createDefaultMapGrid(),coord={x:4,y:4};
                    const fixture={name:contextObj.title,characters:[{name:'Player context',is_user:true,description:contextObj.characters||''}],static_entries:[{title:'Scenario',content:contextObj.scenario_name+' '+(contextObj.brief_summary||'')},{title:'World lore',content:contextObj.static_lore||''}],chat_history:[{type:'chat',content:contextObj.recent_events||''}],worldMap:{currentLocation:coord,grid}};
                    try{
                        onProgress?.(1,1,'Starting location');
                        const raw=await APIService.callAI(StoryQuality.mapPrompt(fixture,[coord]),false,null,false,{profile:'structured',mobileAgent:'map',max_tokens:384});
                        const valid=StoryQuality.parseMapResponse(raw,[coord],[],x=>UTILITY.parseAdjacentLocationsXml(x));
                        if(valid.length){const target=grid.find(l=>l.coords.x===coord.x&&l.coords.y===coord.y);Object.assign(target,valid[0]);}
                    }catch(err){console.warn('Starting location was not generated; keeping map empty.',err);}
                    return grid;
                }""")
rep('const chunkSize = 3;', 'const chunkSize = state.apiProvider==="koboldcpp"?1:3;')
rep("const aiResponse = await APIService.callAI(prompt, false, null, false, { profile: 'structured' });\n                            const locationsArray = UTILITY.parseAdjacentLocationsXml(aiResponse);",
    "const aiResponse = await APIService.callAI(prompt, false, null, false, { profile: 'structured', mobileAgent:'map', max_tokens:384 });\n                            const locationsArray = StoryQuality.parseMapResponse(aiResponse,batch,state.worldMap.grid,x=>UTILITY.parseAdjacentLocationsXml(x));")
rep("const aiResponse = await APIService.callAI(prompt, false, null, false, { profile: 'structured' });", "const aiResponse = await APIService.callAI(prompt, false, null, false, { profile: 'structured', mobileAgent:'mapNpc', max_tokens:320 });")
rep('if (state.enableLocationCharacters !== false) {\n                                            this.generateLocationCharacters(targetLoc, true)', 'if (state.enableLocationCharacters !== false && StoryQuality.confirmedLocation(targetLoc,state)) {\n                                            this.generateLocationCharacters(targetLoc, true)')
# Keep regional full-map generation explicit and background rather than masquerading as story turns.
rep("{ profile: 'structured', max_tokens: 3072 }", "{ profile: 'structured', max_tokens: state?.apiProvider==='koboldcpp'?768:3072, mobileAgent:'map' }",2)
# Decode HTTP error bodies once. A plain-text server error must not be masked
# by a second read of an already consumed Response.
rep('try { errorDetails += ` Message: ${(await res.json()).error.message}`; } catch (e) { errorDetails += ` Response body: ${await res.text()}`; }', 'const errorBody=await res.text().catch(()=>\'\');try { errorDetails += ` Message: ${JSON.parse(errorBody).error?.message||errorBody}`; } catch (e) { errorDetails += ` Response body: ${errorBody}`; }')
# Name cleanup is validation, not silently replacing incorrect canon.
rep("const val = parseInt(e.target.value, 10);\n                        globalSettings.koboldcpp_context_size = val > 0 ? val : 20480;", """const val = StoryQuality.contextValue(e.target.value);
                        if(val===null){ctxInput.value=StoryQuality.contextValue(globalSettings.koboldcpp_context_size)||4096;UIManager.showNotification('Enter a context of at least 1024 tokens, e.g. 4096.','warning');return;}
                        globalSettings.koboldcpp_context_size = val;""")
rep("ctxInput.value = globalSettings.koboldcpp_context_size || 20480;", "ctxInput.value = StoryQuality.contextValue(globalSettings.koboldcpp_context_size)||4096;")
# Delete/rewind must immediately invalidate in-flight choices.
rep("            executeDelete(index, mode) {\n                const state = ReactiveStore.state;", "            executeDelete(index, mode) {\n                const state = ReactiveStore.state;\n                this._clearResponseOptions();")
# On an empty narrative use the existing safe scenario/new playthrough paths.
# Clear stale choices immediately, but do not modify saved world data.
s=s.replace('                // Self-healing: Ensure every message in chat history has a unique ID', '''                if(!StoryQuality.visible(state.chat_history).length){
                    ReaderFlow.cancelChoices();
                    const options=document.getElementById('response-options-container');if(options){options.replaceChildren();options.classList.add('hidden');}
                    NarrativeController.updateChatInputShrinkState();
                }

                // Self-healing: Ensure every message in chat history has a unique ID''',1)
# The normal renderer can add a scenario banner; put actions into the empty
# conversation after rendering, without ever deleting the original narrative.
anchor=" + StoryMemory.pageControl(historyPage,'bottom');"
rep(anchor,anchor+'''
                if(!StoryQuality.visible(state.chat_history).length){
                    const empty=document.createElement('div');empty.className='p-4 mx-auto max-w-lg text-center space-y-3';
                    empty.innerHTML='<h3 class="font-bold text-lg">Start your adventure</h3><button type="button" class="graphite-nav-button w-full" id="restart-saved-scenario">Restart story</button><button type="button" class="graphite-nav-button w-full" id="generate-fresh-scenario">Generate new introduction</button><p class="text-sm opacity-70">Creates a new playthrough or scenario. Your saved character and world remain available.</p>';
                    chatWindow.append(empty);
                    empty.querySelector('#restart-saved-scenario').onclick=async()=>{
                        const storyId=StateManager.getLibrary().active_story_id;
                        const story=await DBService.getStory(storyId);
                        const narrative=await DBService.getNarrative(StateManager.getLibrary().active_narrative_id);
                        const scenario=(story?.scenarios||[]).find(x=>x.id===narrative?.scenario_id)||(story?.scenarios||[])[0];
                        if(scenario)await LibraryController.createNarrativeFromScenario(storyId,scenario.id);
                        else UIManager.showNotification('No saved opening. Use Generate new introduction.','warning');
                    };
                    empty.querySelector('#generate-fresh-scenario').onclick=()=>LibraryController.startInStoryGeneration(StateManager.getLibrary().active_story_id);
                }''')
p.write_text(s,encoding='utf-8')
g=p.parent/'generation-options.js'
t=g.read_text(encoding='utf-8')
t=t.replace("String(s?.system_prompt||'You are a storyteller.')","String(typeof StoryQuality!=='undefined'?StoryQuality.system(s?.system_prompt):s?.system_prompt||'You are a storyteller.')")
t=t.replace("const v=s?.[key];let original;try{original=UTILITY.getHardcodedSystemPrompts()[key];}catch{}","let v=s?.[key];let original;try{original=UTILITY.getHardcodedSystemPrompts()[key];if(typeof StoryQuality!=='undefined')v=StoryQuality.upgrade(key,v);}catch{}")
t=t.replace("return !!s&&(manual||this.chance(s.visual_master_probability)>0)", "return !!s&&(manual||this.chance(s.visual_master_probability)>0)&&(manual||typeof window==='undefined'||!window.EllipsisPollinations?.cooldownRemaining?.())")
g.write_text(t,encoding='utf-8')
f=p.parent/'pollinations-free.js';t=f.read_text(encoding='utf-8')
t=t.replace('Object.freeze({generate:trackedGenerate, dimensions})','Object.freeze({generate:trackedGenerate, dimensions, cooldownRemaining:()=>active?1:Math.max(0,nextRequestTime()-Date.now())})')
f.write_text(t,encoding='utf-8')
print('PASS: story quality integration, grounded map, background map calls, context validation and empty story actions')
