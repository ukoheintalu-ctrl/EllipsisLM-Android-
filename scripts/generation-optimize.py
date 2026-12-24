from pathlib import Path
import sys
p=Path(sys.argv[1]);s=p.read_text()
def replace(a,b,n=None):
 global s
 c=s.count(a)
 if not c or (n is not None and c!=n):raise RuntimeError(f'expected {n or "at least one"}, found {c}: {a[:120]}')
 s=s.replace(a,b)
def method(name,fn,end=None):
 global s
 start=s.index('            '+name)
 stop=s.index(end,start+1) if end else s.index('\n            },',start)+len('\n            },')
 t=s[start:stop];s=s[:start]+fn(t)+s[stop:]
def r(t,a,b):
 if a not in t:raise RuntimeError('missing method anchor '+a[:120])
 return t.replace(a,b)
replace('<script src="./mobile-agents.js"></script>','<script src="./mobile-agents.js"></script>\n    <script src="./generation-options.js"></script>',1)
# Defaults, persistence, and real selected instructions.
method('getDefaultStorySettings()',lambda t:r(r(r(t,'event_master_probability: 0,','event_master_probability: GenerationOptions.chance(globals.default_event_master_probability),'),'visual_master_probability: 0,','visual_master_probability: GenerationOptions.chance(globals.default_visual_master_probability),'),"responseLength: globals.default_responseLength || 'normal',","responseLength: globals.default_responseLength || 'normal',\n                    responseStyle: globals.default_responseStyle || 'normal',"))
replace("'prompt_auto_static_knowledge', 'prompt_stats_init',\n                            'prompt_text_mode',","'prompt_auto_static_knowledge', 'prompt_stats_init',\n                            'prompt_timeline_extractor', 'prompt_relationship_matrix', 'swarm_scratchpad_prompt', 'swarm_director_prompt', 'prompt_objectivity_description', 'prompt_objectivity_thoughts',\n                            'prompt_text_mode',",1)
replace("'default_visual_master_probability', 50);","'default_visual_master_probability', 0);",1)
replace('let modelInstructions = charToAct.model_instructions || state.system_prompt;','let modelInstructions = GenerationOptions.system(state,charToAct);',1)
replace("event_master_prompt: replacer(state.event_master_prompt || ''),","event_master_prompt: isDirectMessage ? '' : replacer(state.event_master_prompt || ''),",1)
method('buildPrompt(',lambda t:r(t,'''                // Simple auto-consume logic for event master
                if (state.event_master_prompt) {
                    state.event_master_prompt = '';
                    StateManager.saveState();
                }''','''                // Previewing or building an unrelated prompt must not consume the event.
                if(isForUser||isDirectMessage)components.event_master_prompt='';'''))
# Event Master: one roll per new scene, no leaks into DM/preview; respect disable during generation.
def event(t):
 t=r(t,'checkEventMaster(force = false)','checkEventMaster(force = false, signal = null)')
 t=r(t,'const state = ReactiveStore.state;', 'const state = ReactiveStore.state;\n                const key=MobileAgents.key(state);\n                if(this._eventPending===key||signal?.aborted)return;')
 start=t.index('                // 2. Dice Roll')
 stop=t.index('                // 3. Overlap Guard',start)
 t=t[:start]+'''                // A zero chance clears any pending automatic event; a manual forced event still works.
                if(!force&&!GenerationOptions.chance(state.event_master_probability)){
                    state.event_master_prompt='';return;
                }
                if(!force&&!GenerationOptions.roll(state.event_master_probability))return;

'''+t[stop:]
 t=r(t,'UIManager.showLoadingSpinner("The Event Master is plotting...");','this._eventPending=key;\n                UIManager.showLoadingSpinner("The Event Master is plotting...");')
 t=r(t,'APIService.callAI(prompt, false, controller.signal);',"APIService.callAI(prompt, false, signal||controller.signal, true,{mobileAgent:force?'eventManual':'event'});\n                    if(!MobileAgents.current(key,force?'eventManual':'event')||signal?.aborted||(!force&&!GenerationOptions.chance(state.event_master_probability)))return;")
 t=r(t,'UIManager.hideLoadingSpinner();','if(this._eventPending===key)this._eventPending=null;\n                    UIManager.hideLoadingSpinner();')
 return t
method('async checkEventMaster(',event)
method('buildEventMasterPrompt()',lambda t:r(r(t,".filter(m => m && m.type === 'chat' && !m.isHidden)",".filter(m => m && m.type === 'chat' && !m.isHidden && !m.exclusive_to_char_id)"),'return `${basePrompt}',"return `${GenerationOptions.fill(basePrompt,{chat_history:recentHistory,transcript:recentHistory})}"))
# Honor the event in Director Mode, including the manual Event Master selection.
replace("state.swarmMode && typeof SwarmOrchestrator !== 'undefined' && selectorVal !== 'event_master'","state.swarmMode && typeof SwarmOrchestrator !== 'undefined'",2)
replace("const forcedId = selectorVal === 'any' ? null : selectorVal;\n                        await this._executeSwarmTurn('', forcedId);","const forcedId = selectorVal === 'any'||forceEventMaster ? null : selectorVal;\n                        if(forceEventMaster)selectorElement.value='any';\n                        await this._executeSwarmTurn('', forcedId,null,[],forceEventMaster);",1)
replace("const forcedId = selectorVal === 'any' ? null : selectorVal;\n                    await this._executeSwarmTurn(messageContent, forcedId, null, userImages);","const forcedId = selectorVal === 'any'||forceEventMaster ? null : selectorVal;\n                    if(forceEventMaster)selectorElement.value='any';\n                    await this._executeSwarmTurn(messageContent, forcedId, null, userImages,forceEventMaster);",1)
def swarm(t):
 t=r(t,'userImages = [])','userImages = [], forceEventMaster = false)')
 t=r(t,"                    // Run Visual Master (Concurrent)\n                    if (typeof VisualMaster !== 'undefined') {\n                        VisualMaster.checkTrigger();\n                    }","                    if(targetMessageIndex===null)await this.checkEventMaster(forceEventMaster,this.RUNTIME.activeRequestAbortController.signal);\n                    const usedEvent=GenerationOptions.event(state);")
 t=r(t,'// Commit each character response as a separate chat bubble, in order.',"if(result.charResponses?.length)GenerationOptions.consumeEvent(state,usedEvent);\n                    // Commit each character response as a separate chat bubble, in order.")
 return t
method('async _executeSwarmTurn(',swarm)
# Standard narrative consumes the instruction only after successful generation.
method('async triggerAIResponse(',lambda t:r(r(t,'const prompt = PromptBuilder.buildPrompt(targetId, false, historyOverride, directiveCustomInstruction);','const usedEvent=GenerationOptions.event(state);\n                    const prompt = PromptBuilder.buildPrompt(targetId, false, historyOverride, directiveCustomInstruction);'),'// 6. Stream Result IMMEDIATELY (Non-blocking display)','if(responseText?.trim())GenerationOptions.consumeEvent(state,usedEvent);\n                    // 6. Stream Result IMMEDIATELY (Non-blocking display)'))
# Visual auto generation after scene, not before. Manual image generation is unchanged.
replace('visualBlocker = VisualMaster.checkTrigger();','visualBlocker = null;')
replace('this.maybeGenerateResponseOptions();\n                }\n            },','this.maybeGenerateResponseOptions();\n                    if(targetMessageIndex===null && typeof VisualMaster!==\'undefined\'){const visualKey=MobileAgents.key(state);setTimeout(()=>{if(MobileAgents.current(visualKey,\'visual\'))VisualMaster.checkTrigger();},0);}\n                }\n            },',1)
# Visual Master never competes as foreground for a story, does not commit after disabling/switching.
method('checkTrigger()',lambda t:t) if False else None
start=s.index('        const VisualMaster = {'); stop=s.index('        const SwarmOrchestrator = {',start)
v=s[start:stop]
v=r(v,'if (Math.random() * 100 > probability) return null;','if (!GenerationOptions.roll(probability)) return null;')
v=r(v,'const state = ReactiveStore.state;\n                \n                // Guard:', 'const state = ReactiveStore.state;\n                const key=MobileAgents.key(state);\n                \n                // Guard:')
v=r(v,'UIManager.hideLoadingSpinner();\n                    }\n                })();','if(MobileAgents.current(key)) {UIManager.renderChat();ReactiveStore.forceSave();}\n                    }\n                })();')
v=r(v,'const state = ReactiveStore.state;\n\n                // --- RESOLVE INDEX','const state = ReactiveStore.state;\n                const key=MobileAgents.key(state), feature=isInternalPlaceholder?\'visual\':\'visualManual\';\n                const valid=()=>MobileAgents.current(key,feature)&&GenerationOptions.visualEnabled(StateManager.getState(),!isInternalPlaceholder);\n\n                // --- RESOLVE INDEX')
v=r(v,".filter(m => m && m.type === 'chat' && !m.isHidden)",".filter(m => m && m.type === 'chat' && !m.isHidden && !m.exclusive_to_char_id)")
v=r(v,'const prompt = `${systemPrompt}',"const prompt = `${GenerationOptions.fill(systemPrompt,{chat_history:recentHistory,characters:charPersonas,location:locationContext})}")
v=r(v,'const visualDescription = await APIService.callAI(prompt, false);',"if(!valid())throw new DOMException('Visual request cancelled','AbortError');\n                    const visualDescription = await APIService.callAI(prompt,false,null,true,{mobileAgent:feature});\n                    if(!valid())throw new DOMException('Visual request cancelled','AbortError');")
v=r(v,'if (!blob) throw new Error("Image generation failed.");',"if(!valid())throw new DOMException('Visual request cancelled','AbortError');\n                    if (!blob) throw new Error(\"Image generation failed.\");")
v=r(v,'await DBService.saveImage(imageId, blob);',"await DBService.saveImage(imageId, blob);\n                    if(!valid())throw new DOMException('Visual request cancelled','AbortError');")
v=r(v,'if (typeof UIManager !== \'undefined\' && UIManager.showNotification) {\n                        UIManager.showNotification("Visual generation failed:',"if (err.name!=='AbortError'&&typeof UIManager !== 'undefined' && UIManager.showNotification) {\n                        UIManager.showNotification(\"Visual generation failed:")
v=r(v,"} else if (typeof UIManager !== 'undefined' && UIManager.hideLoadingSpinner) {","} else if (!isInternalPlaceholder && typeof UIManager !== 'undefined' && UIManager.hideLoadingSpinner) {")
s=s[:start]+v+s[stop:]
# User templates actually feed Director's requests; retain essential context and parse protocol.
method('buildSwarmScratchpadPrompt(',lambda t:r(t,'// Text Mode: let the character decide,', '''const custom=GenerationOptions.custom(state,'swarm_scratchpad_prompt',{character_name:char.name,objective_description:objectiveDescription,character_description:descSource,recent_history:recentHistory,world_lore:worldLore,user_action:userAction});
                if(custom)prompt+='\\n\\n### CUSTOM AGENT INSTRUCTIONS\\n'+custom;
                const thoughts=GenerationOptions.custom(state,'prompt_objectivity_thoughts',{character_name:char.name,objective_description:objectiveDescription,personal_goal:char.goal||char.description||'',relationships:MobileAgents.journalContext(state),sensations:objectiveDescription});
                if(thoughts)prompt+='\\n\\n### CUSTOM OBJECTIVITY INSTRUCTIONS\\n'+thoughts;
                // Text Mode: let the character decide,'''))
method('buildSwarmDirectorPrompt(',lambda t:r(t,'return prompt;', '''const custom=GenerationOptions.custom(state,'swarm_director_prompt',{recent_history:recentHistory,winner_intents:winnerThoughts,character_descriptions:otherCharsContext,primary_speaker:primaryName,world_lore:worldLore,objective_description:objectiveDescription,user_action:userAction});
                if(custom)prompt+='\\n\\n### CUSTOM DIRECTOR INSTRUCTIONS\\n'+custom;
                if(GenerationOptions.event(state))prompt+='\\n\\n### SECRET PLOT EVENT\\nIncorporate this event organically: '+GenerationOptions.event(state);
                return prompt;'''))
method('buildSwarmCharacterResponsePrompt(',lambda t:r(r(r(t,"char.model_instructions || state.systemPrompt || 'You are a creative roleplay AI.'","GenerationOptions.system(state,char)"),"const style = state.responseStyle || 'prose';","const style = GenerationOptions.style(state);"),'''} else {
                    prompt += "### FORMATTING GUIDELINE\\nWrite in roleplay style. Use asterisks for actions (*) and plain text for speech.\\n\\n";
                }''','''} else if(style==='roleplay') {
                    prompt += "### FORMATTING GUIDELINE\\nWrite in roleplay style. Use asterisks for actions (*) and plain text for speech.\\n\\n";
                }
                if(GenerationOptions.event(state))prompt+='\\n\\n### SECRET EVENT MASTER INSTRUCTION\\nDo not repeat or mention the instruction; incorporate it naturally. '+GenerationOptions.event(state)+'\\n\\n';'''))
# Unified style conversion, preserving paragraphs and normal narrative.
method('toProse(',lambda t:'''            toProse(text) {
                return GenerationOptions.format(UTILITY.stripThinking(text||''),'prose');
            },''')
method('toRoleplay(',lambda t:'''            toRoleplay(text) {
                return GenerationOptions.format(UTILITY.stripThinking(text||''),'roleplay');
            },''')
# Disable a slider immediately rather than letting an already stored event leak into the next turn.
replace('const el = document.getElementById(\'event-master-prob-value\');\n                        if (el) el.textContent = `${val}%`;','const el = document.getElementById(\'event-master-prob-value\');\n                        if (el) el.textContent = `${val}%`;\n                        if(Number(val)===0)state.event_master_prompt=\'\';',1)
# Keep visual/response style context meter current when changed.
replace("'event_master_prompt', 'responseLength', 'geminiModel'","'event_master_prompt', 'responseLength', 'responseStyle', 'geminiModel'",1)
# Move all master context off private DM and preserve custom prompt choices after cache change.
p.write_text(s)
# Reader: length and style rules applied to every actual narrative generation, including Full and Director.
m=p.parent/'reader-flow.js';a=m.read_text()
a=r(a,"const target=opening?256:profile==='full'?configured:(profile==='balanced'?balanced:fast)[length]||384;","const full={short:256,medium:512,normal:configured,long:1024,novel:1536};\n        const target=opening?Math.min(256,full[length]||256):((profile==='full'?full:profile==='balanced'?balanced:fast)[length]||384);")
a=r(a,"const instruction='\\n\\nWriting budget: aim for about '+words+' words or fewer. Finish on a complete sentence with natural punctuation and a clear point for the player to act. Do not leave an unfinished sentence. Do not list action choices in the story text.\\n';","const instruction='\\n\\n### GENERATION SETTINGS\\n'+GenerationOptions.lengthRule(state)+' '+GenerationOptions.styleRule(state)+' '+(state.apiProvider==='koboldcpp'?'Writing budget: aim for about '+words+' words or fewer. ':'')+'Finish on a complete sentence with natural punctuation and a clear point for the player to act. Do not leave an unfinished sentence. Do not list action choices in the story text.\\n';")
a=r(a,"if(MobileEdition.isFast(state)){\n            const ctx=","if(state.apiProvider==='koboldcpp'){\n            const ctx=")
a=r(a,"const input=local?this.guidance(prompt,state,tokens):prompt;","const input=this.guidance(prompt,state,tokens||768);")
a=r(a,"        return data;\n    },\n    lastAI", "        data.text=GenerationOptions.limit(data.text||text,state);\n        return data;\n    },\n    lastAI")
a=r(a,"last.id||last.timestamp||'',String(last.content||'')","last.id||last.timestamp||'',String(last.content||''),state.prompt_response_options_gen||''")
a=r(a,"        return 'Suggest four distinct, plausible next actions", """        const latest=String(last.content||'').slice(-1800);
        const custom=GenerationOptions.custom(state,'prompt_response_options_gen',{context:prior,last_response:latest,user_character:char?.name||'the player'});
        if(custom)return custom+'\\nReturn ONLY four numbered short actions or spoken lines (6–14 words). No labels, Markdown, explanations, intentions, or outcomes.';
        return 'Suggest four distinct, plausible next actions""")
m.write_text(a)
# Compact prompt: event is included even alongside directives and style settings.
m=p.parent/'mobile-edition.js';a=m.read_text()
start=a.index('        const instruction=');end=a.index('\n        const anchor=',start)
a=a[:start]+"""        const instruction=(clean(c.customInstruction)||('Write the next response for '+c.charToAct.name+'. Stay in character.'+(c.isForUser?' Write only for the selected player.':' Do not write actions or dialogue for the player.')))+(c.event_master_prompt&&!c.isDirectMessage?'\\nSecret plot event (incorporate naturally): '+cut(c.event_master_prompt,450):'')+(c.isDirectMessage?'\\nRespond as a brief private message.':'');"""+a[end:]
a=r(a,"+(state.responseLength==='long'||state.responseLength==='novel'?'Use the available space for immersive prose.':'Write a concise, engaging continuation.')","+(c.isDirectMessage?'Write a natural private message.':GenerationOptions.lengthRule(state)+' '+GenerationOptions.styleRule(state))")
m.write_text(a)
# Avoid referencing GenerationOptions in older pre-patch tests; scripts after this patch load it.
m=p.parent/'mobile-agents.js';a=m.read_text()
a=r(a,"return agent==='turnAnalysis' ? f.analysis||f.stats||f.journal : !agent || f[agent]!==false;", "return agent==='turnAnalysis' ? f.analysis||f.stats||f.journal : agent==='event'?GenerationOptions.chance(s.event_master_probability)>0:agent==='visual'||agent==='visualManual'?GenerationOptions.visualEnabled(s,agent==='visualManual'):!agent || f[agent]!==false;")
a=r(a,"j.agent==='text'||j.agent==='director'?0","j.agent==='text'||j.agent==='director'||j.agent==='event'||j.agent==='eventManual'?0")
a=r(a,"choices:192,text:256","choices:192,text:256,event:192,eventManual:192,visual:192,visualManual:192,director:256")
m.write_text(a)
# Follow-up integration: correct message lookup if a lore/image entry follows the scene.
s=p.read_text()
replace('lastIndex = (targetMessageIndex !== null) ? targetMessageIndex : (state.chat_history.length - 1);','lastIndex = (targetMessageIndex !== null) ? targetMessageIndex : state.chat_history.findLastIndex(m=>m?.type===\'chat\'&&m.character_id===char.id&&!m.isHidden);',1)
replace('const targetIndex=(targetMessageIndex!==null)?targetMessageIndex:state.chat_history.length-1;', "const targetIndex=(targetMessageIndex!==null)?targetMessageIndex:state.chat_history.findLastIndex(m=>m?.type==='chat'&&m.character_id===targetId&&!m.isHidden);",1)
replace("state.apiProvider==='koboldcpp' ? ReaderFlow.guidance(prompt,state,ReaderFlow.storyBudget(state)) : prompt","ReaderFlow.guidance(prompt,state,ReaderFlow.storyBudget(state))")
# Raw preview is read-only and matches current generation instructions.
replace('const promptObj = PromptBuilder.buildPrompt(charId);','const promptObj = ReaderFlow.guidance(PromptBuilder.buildPrompt(charId),state,ReaderFlow.storyBudget(state));',1)
# Director objective analysis remains independent of ordinary post-turn analysis, but belongs to
# Director Mode's own bounded requests. Do not spend a call on an inactive Director.
replace('objectiveDescription = await APIService.callAI(objPrompt, false, signal);',"objectiveDescription = await APIService.callAI(objPrompt,false,signal,true,{mobileAgent:'director'});",1)
# Apply the event itself to the final director scene even when it chooses a narrator.
# Clearly distinguish default user-described preferences from provider limits.
replace('Probability of generating scene visuals.','Probability of generating scene visuals after a story response. Requires an enabled image backend.')
p.write_text(s)
s=p.read_text()
method('buildObjectivityDescriptionPrompt(',lambda t:r(t,'return prompt;',"""const custom=GenerationOptions.custom(state,'prompt_objectivity_description',{character_name:char.name,history:transcript,user_action:userAction});
                if(custom)prompt+='\\n\\n### CUSTOM OBJECTIVITY INSTRUCTIONS\\n'+custom;
                return prompt;"""))
p.write_text(s)
s=p.read_text()
# Full and remote paths must not contradict unified story length/style settings.
def full_prompt(t):
 start=t.index('                // Response Length Instruction')
 end=t.index('                p += " Do not repeat',start)
 return t[:start]+'''                // Private text has its own instructions; narrative settings are independent.
                if (!components.isDirectMessage && !components.isForUser) {
                    p += " " + GenerationOptions.lengthRule(state) + " " + GenerationOptions.styleRule(state);
                }

'''+t[end:]
method('buildDefaultPrompt(',full_prompt)
# Protect private/example history in full mode, not only compact mode.
method('buildDefaultPrompt(',lambda t:r(t,"(state.chat_history || []).filter(m => m && m.isHidden)","(state.chat_history || []).filter(m => m && m.isHidden && m.type==='chat' && (!m.exclusive_to_char_id||m.exclusive_to_char_id===components.charToAct.id))"))
p.write_text(s)
