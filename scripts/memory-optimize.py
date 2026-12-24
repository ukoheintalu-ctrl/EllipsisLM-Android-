#!/usr/bin/env python3
"""Wire persistent story memory into the 1.5 web engine after existing patches."""
from pathlib import Path
import sys
p=Path(sys.argv[1]); s=p.read_text(encoding='utf-8')
def replace(old,new):
    global s
    if s.count(old)!=1:
        raise RuntimeError(f'Expected unique anchor {old[:110]!r}; got {s.count(old)}')
    s=s.replace(old,new,1)
replace('<script src="./generation-options.js"></script>', '<script src="./generation-options.js"></script>\n    <script src="./story-memory.js"></script>')
# Main story path only. User-writing and direct messages keep their existing engine.
replace('components.isForUser = isForUser;\n\n                // Previewing',
        '''components.isForUser = isForUser;
                if (!isForUser && !isDirectMessage) {
                    const history=historyOverride || state.chat_history || [];
                    const meta=StoryMemory.meta(components,state,history);
                    const images=[]; components.history.slice(-2).forEach((m,index)=>{if(m.images?.length)images.push({index,imageIds:m.images});});
                    return StoryMemory.attach({text:'',images},meta);
                }

                // Previewing''')
# Swarm path uses same exact action and context allocation, retaining the director's cues.
replace('const prompt = PromptBuilder.buildSwarmCharacterResponsePrompt(char, directive, userAction, state, scratchpadResult, objectiveDescription);',
        '''const base = PromptBuilder.buildSwarmCharacterResponsePrompt(char, directive, userAction, state, scratchpadResult, objectiveDescription);
                const components=PromptBuilder.getPromptComponents(char.id);
                const prompt=components?StoryMemory.attach(base,StoryMemory.meta(components,state,state.chat_history,{directive,objective:objectiveDescription,thoughts:scratchpadResult?.thoughts})):base;''')
# Prompt object has real text even outside ReaderFlow (preview and other consumers).
replace("return StoryMemory.attach({text:'',images},meta);",
        "return StoryMemory.attach({text:StoryMemory.render(meta,ReaderFlow.storyBudget(state)).text,images},meta);")
# The visualizer previously displayed unbounded pre-trimmed history in Full mode.
start=s.index('                if(MobileEdition.isFast(state)){\n                    const input=ReaderFlow.guidance(MobileEdition.compactPrompt')
end=s.index('                // 1. Model Instructions',start)
s=s[:start]+'''                if(state.apiProvider==='koboldcpp' && !components.charToAct.is_user){
                    try{
                        const tokens=ReaderFlow.storyBudget(state);
                        const render=StoryMemory.render(StoryMemory.meta(components,state,state.chat_history),tokens);
                        const a=render.sections, val=x=>[UTILITY.estimateTokens(x),x.length];
                        const vals=[val(a.system+a.anchor),val(a.lore),val(a.memory),val(a.cast),val(a.context),val(a.history)];
                        const used=vals.reduce((sum,v)=>sum+v[0],0);
                        this._updateVisualizerUI(...vals.flat(),Math.max(0,limit-used),limit,providerName+' · estimated; memory included',render.pruned);
                    }catch(e){console.warn('Context estimate:',e.message);this._updateVisualizerUI(0,0,0,0,0,0,0,0,0,0,0,0,limit,limit,providerName+' · action too long',0);}
                    return;
                }

'''+s[end:]
replace("id: currentState.narrativeId,\n                    name: currentState.narrativeName,", "id: currentState.narrativeId,\n                    story_id: currentState.id,\n                    name: currentState.narrativeName,")
# The memory area is clearly explained and exportable without general file permissions.
anchor='<label for="reader-story-token-limit"'
if s.count(anchor)<1:raise RuntimeError('Settings insertion missing')
s=s.replace(anchor,'''<div class="my-2 rounded-lg border border-teal-700/50 bg-teal-950/30 p-3 text-sm text-gray-200"><strong class="text-teal-300">Persistent story memory · always on</strong><p class="text-xs mt-1">On first launch the app creates a private StoryMemory folder. Each story has its own folder and each playthrough has a separate event record; supports 500+ saved stories, limited only by available storage. Full chat history stays saved; only relevant memory is sent to the model. This does not increase the model's RAM context.</p><button type="button" class="rounded bg-teal-800 px-3 py-2 mt-2" onclick="StoryMemory.exportActive()">Export current story memory</button></div>
<label for="reader-story-token-limit"''')
replace("document.addEventListener('DOMContentLoaded', () => app.init());", "StoryMemory.install();\n        document.addEventListener('DOMContentLoaded', () => app.init());")
# Bounded visible history pages; the full history remains in IndexedDB.
replace('                // 5. Generate HTML\n                // --- Current Scenario Banner ---', "                const historyPage=(typeof TextModeController!=='undefined'&&TextModeController.isActive())?{start:0,end:state.chat_history.length,total:state.chat_history.length,latest:true}:StoryMemory.page(state);\n                // 5. Generate HTML\n                // --- Current Scenario Banner ---")
replace('                if (scenarioEntry && scenarioEntry.content) {', '                if (historyPage.start===0 && scenarioEntry && scenarioEntry.content) {')
replace("                chatWindow.innerHTML = scenarioBannerHTML + (state.chat_history || [])\n                    .map((msg, index) => {\n                        // Guard against undefined messages during array mutation (Undo/Splice)\n                        if (!msg) return '';\n                        return UIComponents.MessageBubble(msg, index, state);\n                    })\n                    .join('');", "                chatWindow.innerHTML = scenarioBannerHTML + StoryMemory.pageControl(historyPage,'top') + (state.chat_history || []).slice(historyPage.start,historyPage.end)\n                    .map((msg, index) => {\n                        if (!msg) return '';\n                        return UIComponents.MessageBubble(msg, historyPage.start+index, state);\n                    })\n                    .join('') + StoryMemory.pageControl(historyPage,'bottom');")
p.write_text(s,encoding='utf-8')
bridge=p.parent/'android-free.js'; b=bridge.read_text(encoding='utf-8')
old="['/v1/models','/api/v1/model','/v1/chat/completions','/api/extra/abort']"
if b.count(old)!=1:raise RuntimeError('Kobold transport allowlist anchor missing')
bridge.write_text(b.replace(old,"['/v1/models','/api/v1/model','/v1/chat/completions','/api/extra/abort','/api/extra/tokencount']"),encoding='utf-8')
print('PASS: story memory, prompt and transport integration')
