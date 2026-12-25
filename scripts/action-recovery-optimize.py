#!/usr/bin/env python3
"""2.5 release fixes for physical-device reports. Applied after 2.4 patches."""
from pathlib import Path
import sys
p=Path(sys.argv[1]);s=p.read_text(encoding='utf-8')
def replace(old,new):
 global s
 if s.count(old)!=1:raise RuntimeError('Expected unique anchor: '+repr(old[:110])+' got '+str(s.count(old)))
 s=s.replace(old,new,1)
# The settings renderer clones the hidden template; only the live copy gets an ID.
replace('id="diagnostics-settings"','data-diagnostics-settings="true"')
replace('                    container.innerHTML = template.innerHTML;','''                    container.innerHTML = template.innerHTML;
                    const diagnosticsButton=container.querySelector('[data-diagnostics-settings]');
                    if(diagnosticsButton)diagnosticsButton.id='diagnostics-settings';''')
# Avoid an extra 19k-character casting request in local narrator stories.
replace('''                if (pool.length === 0) return null;
                if (MobileEdition.isFast(state)) return MobileEdition.chooseSpeaker(pool,state.chat_history);''','''                if (pool.length === 0) return null;
                if(state.apiProvider==='koboldcpp'){
                    const narrator=pool.find(c=>c.is_narrator||/^narrator$/i.test(c.name||''));
                    if(narrator)return narrator.id;
                    if(MobileEdition.isFast(state))return MobileEdition.chooseSpeaker(pool,MobileAgents.publicMessages(state.chat_history));
                }
                if (MobileEdition.isFast(state)) return MobileEdition.chooseSpeaker(pool,state.chat_history);''')
replace('''                    const recentHistory = state.chat_history.slice(-10).map(m => {
                        const char = ReactiveStore.getCharacter(m.character_id);
                        return `${char ? char.name : 'System'}: ${m.content}`;
                    }).join('\\n');''','''                    const recentHistory = (state.apiProvider==='koboldcpp'?MobileAgents.publicMessages(state.chat_history).slice(-4):state.chat_history.slice(-10)).map(m => {
                        const char = ReactiveStore.getCharacter(m.character_id);
                        return `${char ? char.name : 'System'}: ${state.apiProvider==='koboldcpp'?MobileAgents.compactText(m.content,350):m.content}`;
                    }).join('\\n');''')
replace('''                    const response = await APIService.callAI(prompt, false);
                    console.log("[Scriptwriter Response]:", response);''','''                    const response = await APIService.callAI(prompt, false, null, false, state.apiProvider==='koboldcpp'?{mobileAgent:'casting',max_tokens:96}:undefined);
                    console.log("[Scriptwriter Response]:", response);''')
# Pending Living Persona evaluation must not block foreground turns on local phones.
replace('''                if (this._pendingEvolutions.has(targetId)) {''','''                if (state.apiProvider!=='koboldcpp'&&this._pendingEvolutions.has(targetId)) {''')
# Retain a draft review after typing/abort cleanup. It is not a committed message.
replace('''                    if (error.name === 'AbortError') {
                        console.log("Stopped.");
                    } else {''','''                    if(error.name==='StoryDraftNeedsReview'){
                        const request={state,stamp:ReaderFlow.reviewStamp(state),actorId:targetId,userMessage,isAfterMove,targetIndex:targetMessageIndex,userImages};
                        setTimeout(()=>ReaderFlow.showDraftReview(this,error,request),0);
                    } else if (error.name === 'AbortError') {
                        console.log("Stopped.");
                    } else {''')
replace('''                    if (error.name === 'AbortError') {
                        console.log('[Swarm] Generation stopped by user.');
                    } else {''','''                    if(error.name==='StoryDraftNeedsReview'){
                        const request={state,stamp:ReaderFlow.reviewStamp(state),actorId:forcedCharId,userMessage,isAfterMove:false,targetIndex:targetMessageIndex,userImages};
                        setTimeout(()=>ReaderFlow.showDraftReview(this,error,request),0);
                    } else if (error.name === 'AbortError') {
                        console.log('[Swarm] Generation stopped by user.');
                    } else {''')
# Swarm regeneration must also give a review path rather than a fatal error.
replace('''                        if (error.name !== 'AbortError') {
                            if (typeof UIManager !== 'undefined' && UIManager.showToast) {
                                UIManager.showToast(`Swarm Regen Error: ${error.message}`, true);''','''                        if(error.name==='StoryDraftNeedsReview'){
                            const request={state,stamp:ReaderFlow.reviewStamp(state),actorId:error.actorId,userMessage:'',isAfterMove:false,targetIndex:targetIdx,userImages:[]};
                            setTimeout(()=>ReaderFlow.showDraftReview(this,error,request),0);
                        } else if (error.name !== 'AbortError') {
                            if (typeof UIManager !== 'undefined' && UIManager.showToast) {
                                UIManager.showToast(`Swarm Regen Error: ${error.message}`, true);''')
p.write_text(s,encoding='utf-8')
print('PASS: live settings ID, local narrator routing, compact casting, nonblocking persona and review recovery wiring.')
