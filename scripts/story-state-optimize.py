"""3.1 production integration: state authority, local director, compact agent inputs."""
from pathlib import Path
import sys
p=Path(sys.argv[1]);s=p.read_text()
def replace(a,b,n=1):
 global s
 assert s.count(a)>=n, a[:160]
 s=s.replace(a,b,n)
# Explicit user map movement is authoritative. Analysis output is never a command.
start=s.index('                // 1. Apply location changes\n',s.index('            applyAnalysisResults(charId, analysis)'))
end=s.index('                // 2. Apply stat changes',start)
s=s[:start]+'''                // Location suggestions are advisory. A model analysis cannot call
                // moveToLocation and silently trigger a second narrative turn.
                // The player confirms travel with the map; prose may describe travel
                // without the map inventing another arrival.
                // Never update coordinates from a guessed Place/Location field.

'''+s[end:]
replace("const hasLocations = flags.analysis && validLocations.length > 0;","const hasLocations = false; // Map movement is controlled by player confirmation, not analysis.")
# Local Director: one validated story generation, no 4-step model swarm.
replace('''                this._clearResponseOptions();

                // UI Setup for Swarm''','''                this._clearResponseOptions();

                if(state.apiProvider==='koboldcpp'){
                    // Local Director uses the causal beat in StoryMemory.render.
                    // Keep the manual speaker, regeneration index, images and event
                    // controls. Do not execute three redundant model planning passes.
                    await this.checkEventMaster(forceEventMaster);
                    const speaker=forcedCharId||await this.determineNextSpeaker(false);
                    if(speaker)await this.triggerAIResponse(speaker,userMessage,false,targetMessageIndex,null,userImages);
                    return;
                }

                // UI Setup for Swarm''')
# Drop local model casting entirely where the active narrator is available;
# no NPC impersonation on general physical actions. Explicit picker remains intact.
replace("if(state.apiProvider==='koboldcpp'){\n                    const narrator=pool.find(c=>c.is_narrator||/^narrator$/i.test(c.name||''));\n                    if(narrator)return narrator.id;\n                    if(MobileEdition.isFast(state))return MobileEdition.chooseSpeaker(pool,MobileAgents.publicMessages(state.chat_history));\n                }","""if(state.apiProvider==='koboldcpp'){
                    const latest=MobileAgents.recentPublic(state.chat_history,1)[0];
                    const action=latest?.character_id===userChar?.id?latest.content:'';
                    const speaker=StoryQuality.routeSpeaker(pool,action,isAfterMove);
                    if(speaker)return speaker.id;
                    // If the story's narrator is inactive, respect that setting and
                    // choose from active characters without expensive casting calls.
                    return MobileEdition.chooseSpeaker(pool,MobileAgents.publicMessages(state.chat_history));
                }""")
# Persona uses public evidence, never private messages. Preserve user-authored persona
# in source storage; send only a compact excerpt in local model context.
replace("const visibleHistory = chatHistory.filter(m => m.type === 'chat' && !m.isHidden);\n                const historySlice = visibleHistory.slice(-21, -1);","const visibleHistory = chatHistory.filter(m => m.type === 'chat' && !m.isHidden && !m.exclusive_to_char_id);\n                const historySlice = state.apiProvider==='koboldcpp'?visibleHistory.slice(-7):visibleHistory.slice(-21, -1);")
replace("return `${speaker.name}: ${UTILITY.stripThinking(msg.content || '')}`;\n                }).join('\\n\\n');\n\n                return promptTemplate\n                    .replace(/\\{base_persona\\}/g, basePersona)","return `${speaker.name}: ${state.apiProvider==='koboldcpp'?MobileAgents.compactText(UTILITY.stripThinking(msg.content || ''),260):UTILITY.stripThinking(msg.content || '')}`;\n                }).join('\\n\\n');\n\n                return promptTemplate\n                    .replace(/\\{base_persona\\}/g, state.apiProvider==='koboldcpp'?MobileAgents.compactText(basePersona,1000):basePersona)")
# Compact analysis inputs, preserving full extraction schema and explicit custom settings.
replace("text=MobileAgents.compactText(text,1650);","text=MobileAgents.compactText(text,1050);")
replace("currentStateContext=MobileAgents.compactText(currentStateContext,1100);","currentStateContext=MobileAgents.compactText(currentStateContext,650);")
# A map move during active generation can race with the previous response commit.
replace('''                if (targetLocation) {
                    const previousLocationCoords''','''                if (targetLocation) {
                    if(NarrativeController.RUNTIME.activeRequestAbortController||UIManager.RUNTIME.streamingInterval){
                        UIManager.showToast('Finish or stop the current response before travelling.',true);
                        return;
                    }
                    ReaderFlow.cancelChoices();
                    MobileAgents.noteInteraction();
                    const previousLocationCoords''')
# Historical reconstruction must recognize the actual system_event message type.
replace("msg.type === 'system' && msg.content && msg.content.startsWith('You have moved to ')","(msg.type === 'system' || msg.type === 'system_event') && msg.content && msg.content.startsWith('You have moved to ')")
p.write_text(s)
