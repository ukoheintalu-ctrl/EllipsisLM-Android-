from pathlib import Path
import sys
p=Path(sys.argv[1]);s=p.read_text()
old='The free setup installs the required Qwen2.5 3B Instruct Q4_K_M model (about 2.1 GB) and reuses a working KoboldCPP installation. Stop the old Termux server before setup. Local inference requires this 3B model; the previous 1B model is blocked. Keep Termux running.'
assert s.count(old)==2
s=s.replace(old,'The free setup installs one selected Q4_K_M model and reuses working KoboldCPP. The 1B model remains blocked. Stop the old Termux server before setup or switching. Keep Termux running.')
s=s.replace('Local KoboldCPP (3B required · free)','Local KoboldCPP (3B / 4B / 8B · free)')
s=s.replace('bash ~/storage/downloads/kobold-install.sh','bash ~/storage/downloads/kobold-install-profiles.sh')
marker='<h3 class="font-bold text-white">Run KoboldCPP on your Android phone</h3>'
assert s.count(marker)==2
panel="""<div data-local-model-panel class="my-2 rounded-lg border border-gray-600 bg-gray-900/70 p-3 space-y-2">
<label class="block text-sm font-bold text-white">Local model profile<select aria-label="Local model profile" class="block w-full mt-2 bg-gray-800 p-3 rounded text-white">
<option value="balanced">Balanced · Qwen3 4B Instruct 2507 (2.5 GB)</option>
<option value="fast">Fast · Qwen2.5 3B Instruct (2.1 GB)</option>
<option value="storytelling">Storytelling · Stheno 8B v3.2 (4.92 GB)</option>
</select></label>
<p class="text-xs text-gray-400">Choose a model to copy its command. This is separate from phone performance settings. Stop the running server in Termux first; installing downloads only the selected model. Switching never changes your saved story. Stheno is noncommercial.</p>
<div class="flex flex-wrap gap-2"><button type="button" class="bg-gray-700 text-white rounded-lg px-3 py-2" onclick="AndroidFree.localProfileCommand(this,true)">Copy install command</button>
<button type="button" class="bg-gray-700 text-white rounded-lg px-3 py-2" onclick="AndroidFree.localProfileCommand(this,false)">Copy switch command</button>
<button type="button" class="bg-gray-700 text-white rounded-lg px-3 py-2" onclick="AndroidFree.checkLocalProfile(this)">Check running model</button></div>
<p role="status" data-local-model-status class="text-xs text-gray-300">Not checked. The model actually loaded in Termux is used.</p></div>"""
s=s.replace(marker,marker+panel)
p.write_text(s)
