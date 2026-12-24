"""Install Android prose completion, explicit CYOA choices and custom player actions."""
import sys
from pathlib import Path
p=Path(sys.argv[1]);s=p.read_text(encoding='utf-8')
if '<script src="./reader-flow.js"></script>' in s:sys.exit(0)
def sub(a,b):
    global s
    if a not in s:raise RuntimeError('Missing reader patch anchor: '+a[:120])
    s=s.replace(a,b,1)
def section(a,b,fn):
    global s
    start=s.index(a);end=s.index(b,start+len(a))
    s=s[:start]+fn(s[start:end])+s[end:]
sub('<script src="./world-discovery.js"></script>','<script src="./world-discovery.js"></script>\n    <script src="./reader-flow.js"></script>')
sub('</head>','''<style id="reader-flow-css">
#response-options-container{flex-shrink:0;min-height:0;max-height:min(41dvh,350px);overflow-y:auto;overscroll-behavior:contain}
.reader-choice-panel{padding:9px 10px 10px;background:#111827;border:1px solid #334155;border-radius:12px;color:#e5e7eb;display:flex;flex-direction:column;gap:7px}
.reader-choice-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.reader-choice-head strong{font-size:15px;line-height:1.2}
.reader-custom-toggle,.reader-primary,.reader-repair-btn{background:#4338ca;color:#fff;border:1px solid #6366f1;border-radius:8px;padding:8px 11px;font-size:13px;font-weight:650;min-height:42px}
.reader-choice-status{font-size:11px;color:#a6b0c1;line-height:1.35}
.reader-choice-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}
.reader-choice-card{min-width:0;display:flex;align-items:flex-start;gap:7px;padding:9px;background:#1f2937;border:1px solid #3b4b62;border-radius:9px;text-align:left;min-height:46px;color:#edf2f7;touch-action:manipulation}
.reader-choice-card:active{background:#343e70;border-color:#818cf8}
.reader-choice-number{font-size:11px;background:#303b59;color:#c7d2fe;border-radius:6px;min-width:20px;height:20px;display:grid;place-items:center;flex-shrink:0}
.reader-choice-text{display:flex;flex-direction:column;gap:3px;font-size:13px;line-height:1.35;overflow-wrap:anywhere;min-width:0}
.reader-choice-text strong{font-size:12px;color:#c7d2fe}
.reader-custom-form{display:flex;flex-direction:column;gap:6px;padding-top:6px;border-top:1px solid #334155}
.reader-custom-form.hidden{display:none!important}
.reader-custom-form label{font-size:12px;font-weight:600;color:#dbe4f3}
.reader-custom-form textarea{min-height:60px;width:100%;padding:10px;border:1px solid #64748b;border-radius:8px;background:#0f172a;color:#fff;font-size:16px;resize:vertical}
#reader-repair-container{flex-shrink:0;padding:4px 8px;text-align:right}
.reader-repair-btn{background:#1e293b;border-color:#475569;color:#c7d2fe;min-height:38px}
.reader-repair-btn:disabled{opacity:.6}
@media(max-width:360px){.reader-choice-list{grid-template-columns:1fr}}
@media(min-width:650px){.reader-choice-panel{max-width:980px;margin:auto}.reader-choice-list{grid-template-columns:repeat(4,minmax(0,1fr))}}
</style></head>''')
sub('<option value="fast">Fast reading — up to 256 tokens</option><option value="balanced">Balanced — up to 512 tokens</option><option value="full">Full engine — original agents and settings</option>',
    '<option value="fast">Fast reading — adaptive length</option><option value="balanced">Balanced — longer story passages</option><option value="full">Full engine — original agents</option>')
sub('Fast and Balanced stream short replies and pause automatic AI agents. All saved lore remains available. Full restores the original behavior.',
    'Fast and Balanced keep context compact and pause optional background agents. CYOA works when enabled in every profile. Longer passages take more time to generate.')
sub('CYOA works when enabled in every profile. Longer passages take more time to generate.</p></div>',
    '''CYOA works when enabled in every profile. Longer passages take more time to generate.</p>
<label for="reader-story-token-limit" class="block text-sm font-bold text-white mt-3">Story reply token ceiling</label>
<select id="reader-story-token-limit" class="w-full bg-gray-900 rounded p-3 text-white" onchange="ReaderFlow.setMax(this.value)">
<option value="256">256 · shortest</option><option value="384">384</option><option value="512">512</option><option value="768" selected>768 · recommended</option><option value="1024">1024 · longer</option><option value="1536">1536 · very long</option></select>
<p class="text-xs text-gray-400">Actual output depends on your response length, performance profile and model context.</p>
<label class="flex items-start gap-2 text-sm text-gray-200"><input id="reader-finish-sentences" type="checkbox" checked class="mt-1 accent-indigo-500" onchange="ReaderFlow.setFinish(this.checked)">Finish incomplete replies automatically (one short additional local request only when needed)</label></div>''')
sub("if(mobilePerformance)mobilePerformance.value=mobileSettings.mobilePerformance;",
    """if(mobilePerformance)mobilePerformance.value=mobileSettings.mobilePerformance;
                const readerLimit=document.getElementById('reader-story-token-limit');
                if(readerLimit)readerLimit.value=String(mobileSettings.readerMaxTokens||768);
                const readerFinish=document.getElementById('reader-finish-sentences');
                if(readerFinish)readerFinish.checked=mobileSettings.finishStorySentences!==false;""")
sub('<div id="response-options-container" class="relative z-20 hidden"></div>',
    '''<div id="reader-repair-container" class="hidden"><button type="button" class="reader-repair-btn" id="reader-repair-button" onclick="ReaderFlow.repairLast()">Finish last sentence</button></div>
            <div id="response-options-container" class="relative z-20 hidden"></div>''')
sub('Generate 4 suggested actions after AI follows.','Show suggested actions and let you write your own after each story reply.')
sub('return { text: cleanProse, thinking: this.lastThinking };',
    'return { text: cleanProse, thinking: this.lastThinking, finishReason: rawResult?.finishReason || rawResult?.finish_reason || "" };')
sub('if (!isStructured && MobileEdition.isFast(state)) samplers.max_tokens=Math.min(samplers.max_tokens,MobileEdition.limits(state).tokens);',
    'if (!isStructured && !extraOpts?.readerStoryTurn && !extraOpts?.readerAuxiliary && MobileEdition.isFast(state)) samplers.max_tokens=Math.min(samplers.max_tokens,MobileEdition.limits(state).tokens);')
sub('return { text: finalContent, thinking: finalThinking };','return { text: finalContent, thinking: finalThinking, finishReason };')
# OpenRouter metadata for completeness; the automatic finishing pass is local-only.
section('            async callOpenRouter(', '            async call', lambda t:t.replace('return { text: content.trim(), thinking: thinking.trim() };','return { text: content.trim(), thinking: thinking.trim(), finishReason: choice.finish_reason || "" };',1))
sub('const textGenPromise = APIService.callAI(prompt, false, this.RUNTIME.activeRequestAbortController.signal, { returnMeta: true, onToken: MobileEdition.isFast(state) ? MobileEdition.preview(targetMessageIndex) : null });',
    'const textGenPromise = ReaderFlow.completeTurn(prompt, state, this.RUNTIME.activeRequestAbortController.signal, { returnMeta: true, onToken: MobileEdition.isFast(state) ? MobileEdition.preview(targetMessageIndex) : null });')
# Full engine character prose also uses completion, without changing its planner/structured agents.
section('            async _executeDirective(char, directive,', '            /**', lambda t:t.replace('const genResult = await APIService.callAI(prompt, false, signal, { returnMeta: true });','const genResult = await ReaderFlow.completeTurn(prompt, state, signal, { returnMeta: true });',1))
sub('            _clearResponseOptions() {\n                const container',
    '''            _clearResponseOptions() {
                ReaderFlow.cancelChoices();
                document.getElementById('reader-repair-container')?.classList.add('hidden');
                const container''')
sub('                if (state.enableResponseOptions && state.chat_history && state.chat_history.length > 0) {',
    '                if (state.chat_history && state.chat_history.length > 0) {')
section('            maybeGenerateResponseOptions() {','            /**\n             * Handles the selection of a response option.',lambda t:'''            maybeGenerateResponseOptions() {
                ReaderFlow.renderRepair(this);
                const state=ReactiveStore.state;
                if(!state?.enableResponseOptions||!ReaderFlow.lastAI(this,state))return false;
                this.generateResponseOptions();
                return true;
            },
            async generateResponseOptions() {
                return ReaderFlow.requestChoices(this);
            },

''')
# Cancel immediately when player types/send starts or clicks continue; then stale suggestions
# cannot overwrite the next turn. All other clear paths go through _clearResponseOptions.
sub('            async sendMessage() {\n                if (this.RUNTIME.activeRequestAbortController)',
    '            async sendMessage() {\n                ReaderFlow.cancelChoices();\n                if (this.RUNTIME.activeRequestAbortController)')
sub("                            const container = document.getElementById('response-options-container');\n                            if (container) {\n                                container.innerHTML = '';\n                                container.classList.add('hidden');\n                            }",
    "                            NarrativeController._clearResponseOptions();\n                            ReaderFlow.renderRepair(NarrativeController);")
# The original world-opening path is a separate inference call; add the same ending protection.
world=p.with_name('world-discovery.js')
if world.exists():
    w=world.read_text(encoding='utf-8')
    anchor="const result=await APIService.callAI(prompt,false,signal,true,{max_tokens:256,timeoutMs:45000});"
    if anchor not in w:raise RuntimeError('Missing world opening anchor')
    w=w.replace(anchor,"const result=typeof ReaderFlow!=='undefined'?await ReaderFlow.completeTurn(prompt,StateManager.getState(),signal,{silent:true,storyOpening:true,timeoutMs:45000}):await APIService.callAI(prompt,false,signal,true,{max_tokens:256,timeoutMs:45000});",1)
    world.write_text(w,encoding='utf-8')
p.write_text(s,encoding='utf-8')
print('PASS: story completion, mobile CYOA and custom action patches installed')
