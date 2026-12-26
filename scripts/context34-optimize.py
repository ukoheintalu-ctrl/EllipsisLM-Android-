from pathlib import Path
import sys
p=Path(sys.argv[1]);s=p.read_text()
def replace(a,b,n=1):
 global s
 assert s.count(a)==n,(a,s.count(a))
 s=s.replace(a,b)
replace('</select></label>\n<p class="text-xs text-gray-400">Choose a model to copy its command.', '</select></label>\n<label class="block text-sm text-white">Server context<select data-local-context aria-label="Local server context" class="block w-full mt-2 bg-gray-800 p-3 rounded text-white"><option value="4096">4,096 · baseline</option><option value="8192" selected>8,192 · recommended first</option><option value="16384">16,384 · larger stories</option><option value="32768">32,768 · experimental (Qwen)</option></select></label><p class="text-xs text-gray-400">Larger context uses more RAM and takes longer to process. Stheno is limited to 8,192. Stop Termux before switching. After launch, check running model and use detected context to adopt it in the app.</p>\n<p class="text-xs text-gray-400">Choose a model to copy its command.',2)
replace('>Check running model</button></div>', '>Check running model</button><button type="button" class="bg-gray-700 text-white rounded-lg px-3 py-2" onclick="AndroidFree.applyLocalContext(this)">Use detected context</button></div>',2)
replace('placeholder="20480" min="2048" max="262144" step="1024" value="20480"','placeholder="8192" min="1024" max="32768" step="1024" value="4096"')
replace('Default: 20480 (or 53248 for high\n                            context)','Match Termux allocation (4096, 8192, 16384, 32768). Effective context never exceeds verified server capacity.')
replace("const val = StoryQuality.contextValue(e.target.value);","const val = StoryQuality.contextValue(e.target.value);")
replace("if(val===null){ctxInput.value","if(val===null||val>32768){ctxInput.value")
replace("Enter a context of at least 1024 tokens, e.g. 4096.","Enter a context from 1024 to 32768 tokens, matching Termux.")
replace("const maxCtx = 4096; // Default context limit","const maxCtx = MobileAgents.contextLimit(state); // verified effective context")
replace("limit = Math.max(1024,Number(state.koboldcpp_context_size)||4096);","limit = MobileAgents.contextLimit(state);")
p.write_text(s)
