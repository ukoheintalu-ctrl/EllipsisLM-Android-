"""Install the Android World Discovery experience after the mobile reader patch."""
import sys
from pathlib import Path
p=Path(sys.argv[1]);s=p.read_text(encoding='utf-8')
if '<script src="./world-discovery.js"></script>' in s:sys.exit(0)
def sub(a,b):
    global s
    if a not in s:raise RuntimeError('Missing World Discovery anchor: '+a[:120])
    s=s.replace(a,b,1)
sub('<script src="./mobile-edition.js"></script>','<script src="./mobile-edition.js"></script>\n    <script src="./world-discovery.js"></script>')
sub('</head>','''<style id="world-discovery-css">
#world-discovery-modal,#world-sources-modal{position:fixed;inset:0;z-index:2000;display:flex;justify-content:center;align-items:center;background:#090e18de;color:#e5e7eb}
#world-discovery-modal.hidden,#world-sources-modal.hidden{display:none!important}
.world-panel{width:100%;height:100%;max-width:760px;max-height:100dvh;background:#101827;display:flex;flex-direction:column;overflow:hidden;border:1px solid #374151}
.world-top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border-bottom:1px solid #334155}
.world-top h2{font-size:21px;font-weight:700;line-height:1.2}
.world-top button,.world-panel button{cursor:pointer;min-height:44px}
.world-scroll{padding:16px;flex:1;min-height:0;overflow:auto;overscroll-behavior:contain}
.world-label{display:block;color:#dbe4f3;font-size:14px;font-weight:600;margin-bottom:6px}
.world-panel input:not([type=checkbox]),.world-panel select,.world-panel textarea{width:100%;background:#1d2738;color:white;border:1px solid #475569;border-radius:10px;padding:11px 12px;font-size:16px;min-height:44px}
.world-panel textarea{resize:vertical;min-height:82px;max-height:55dvh;overflow-wrap:anywhere;line-height:1.45}
.world-panel textarea.world-compact-field{min-height:46px}
.world-counter{display:block;text-align:right;font-size:12px;color:#aab8cd;line-height:1.4;margin-top:4px;font-variant-numeric:tabular-nums}
.world-counter.world-over-limit{color:#fca5a5;font-weight:650}
.world-panel textarea[aria-invalid=true]{border-color:#f87171}
#author-expand-button{position:fixed;z-index:2147483000;border:1px solid #64748b;border-radius:8px;background:#24344b;color:#f8fafc;padding:7px 10px;font-size:12px;font-weight:650;min-height:34px;box-shadow:0 3px 12px #0005}
#author-expand-button[hidden],#author-editor-modal[hidden]{display:none!important}
#author-editor-modal{position:fixed;inset:0;z-index:2147483001;display:flex;align-items:center;justify-content:center;background:#080e19e8;color:#e5e7eb;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
.author-editor-panel{display:flex;flex-direction:column;gap:12px;width:100%;height:100%;max-width:780px;max-height:100dvh;background:#111827;padding:14px;min-height:0}
.author-editor-panel header,.author-editor-panel footer{display:flex;align-items:center;justify-content:space-between;gap:10px}
.author-editor-panel h2{font-size:18px;font-weight:700;overflow-wrap:anywhere;line-height:1.2}
#author-editor-help,#author-editor-count{font-size:13px;color:#aab8cd;line-height:1.4}
#author-editor-error,#author-editor-count.world-over-limit{color:#fca5a5;font-size:13px}
#author-editor-error:empty{display:none}
#author-editor-text{flex:1;min-height:0;width:100%;background:#1d2738;color:white;border:1px solid #475569;border-radius:10px;padding:12px;font-size:16px;line-height:1.6;resize:none;outline:none}
.author-editor-panel button{flex-shrink:0;min-height:44px;background:#34445b;color:#e5e7eb;border-radius:9px;padding:10px 14px;font-weight:650}
#author-editor-apply{background:#4f46e5;color:white}
@media(min-width:650px){.author-editor-panel{height:94dvh;border-radius:16px}}

.world-catalog-controls{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
.world-catalog-controls>*{flex:1;min-width:130px}
.world-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));gap:10px}
.world-card{display:flex;flex-direction:column;text-align:left;gap:6px;padding:14px;border:1px solid #405069;border-radius:12px;background:#1a2537;color:#e5e7eb;min-height:110px!important}
.world-card strong{font-size:17px;font-weight:750;line-height:1.25}
.world-card span{font-size:12px;color:#a6b0c1}
.world-card .world-card-action{font-size:13px;font-weight:600;color:#a5b4fc;margin-top:auto}
.world-button{border:0;border-radius:10px;background:#4f46e5;color:white;padding:11px 14px;font-weight:650;font-size:14px}
.world-button:disabled{opacity:.55}
.world-subtle{background:#263449;color:#e2e8f0}
.world-panel fieldset{display:flex;flex-direction:column;gap:14px;border:0;min-width:0;margin:0;padding:0}
.world-check{display:flex;gap:9px;align-items:flex-start;font-size:14px;line-height:1.4}
.world-check input{width:20px;height:20px;margin-top:1px;flex-shrink:0;accent-color:#6366f1}
.world-muted{font-size:13px;color:#aab8cd;line-height:1.5}
.world-actions{display:flex;gap:8px;margin-top:14px;flex-wrap:wrap}
.world-actions>*{flex:1}
#world-result{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5;margin:12px 0;color:#e2e8f0;font-size:14px}
#world-sources-list p{border-bottom:1px solid #374151;padding:12px 0;overflow-wrap:anywhere}
#world-sources-list a{color:#a5b4fc;text-decoration:underline}
@media(min-width:650px){.world-panel{height:94dvh;border-radius:16px}}
</style></head>''')
# Mobile menu and discover hub entry points. Keep the existing hub and library intact.
sub('class="block px-4 py-3 text-white hover:bg-gray-700">Story Library</a>','''class="block px-4 py-3 text-white hover:bg-gray-700">Story Library</a>
                        <button onclick="AppController.toggleMobileMenu();WorldDiscovery.open();" class="block w-full text-left px-4 py-3 text-indigo-300 hover:bg-gray-700">Discover fictional worlds</button>
                        <button onclick="AppController.toggleMobileMenu();WorldDiscovery.showSources();" class="block w-full text-left px-4 py-3 text-white hover:bg-gray-700">Story lore sources</button>''')
sub('<button onclick="HubController.search()"','''<button type="button" class="world-button" onclick="WorldDiscovery.open()">Discover worlds</button>
                    <button onclick="HubController.search()"''')
sub('<div id="desktop-header" class="justify-between items-center w-full">','''<div id="desktop-header" class="justify-between items-center w-full">
                <div class="flex gap-2"><button class="world-button" onclick="WorldDiscovery.open()">Worlds</button><button class="world-button world-subtle" onclick="WorldDiscovery.showSources()">Sources</button></div>''')
sub('    <!-- AI Story Architect: Wizard for generating stories from a concept prompt -->','''    <!-- World Discovery: public reference lookup and original adventure maker. -->
    <div id="world-discovery-modal" class="hidden" role="dialog" aria-modal="true" aria-labelledby="world-dialog-title">
      <div class="world-panel">
        <header class="world-top"><div><h2 id="world-dialog-title">Discover worlds</h2><p class="world-muted">Create an original adventure in an existing universe.</p></div><button id="world-close" class="world-button world-subtle" type="button">Close</button></header>
        <div class="world-scroll">
          <div id="world-catalog">
            <label class="world-label" for="world-search">Find a universe</label>
            <div class="world-catalog-controls"><input id="world-search" type="search" placeholder="Naruto, Harry Potter, Azur Lane…" maxlength="100"><select id="world-category" aria-label="World category"><option value="">All worlds</option><option value="anime">Anime &amp; manga</option><option value="video games">Video games</option><option value="books">Books &amp; films</option></select></div>
            <div id="world-grid" class="world-grid"></div>
            <button type="button" id="world-custom" class="world-button world-subtle hidden" style="width:100%;margin-top:12px"></button>
            <p class="world-muted" style="margin-top:14px">Public lore lookups are free. Custom worlds search Wikipedia; listed settings also use supported public community wikis and official sources when available.</p>
          </div>
          <div id="world-setup" class="hidden">
            <button type="button" id="world-back" class="world-button world-subtle" style="margin-bottom:14px">Back to worlds</button>
            <h2 id="world-title" class="text-xl font-bold mb-3"></h2>
            <fieldset id="world-setup-fields">
              <div><label class="world-label" for="world-oc-name">Your character's name</label><textarea class="world-compact-field" id="world-oc-name" rows="1" aria-describedby="world-oc-name-count" placeholder="My character"></textarea><span class="world-counter" id="world-oc-name-count">0 / 1,000 words</span></div>
              <div><label class="world-label" for="world-oc-persona">Your character (optional)</label><textarea id="world-oc-persona" rows="5" aria-describedby="world-oc-persona-count" placeholder="Personality, background, abilities, appearance — or leave blank"></textarea><span class="world-counter" id="world-oc-persona-count">0 / 1,000 words</span></div>
              <div><label class="world-label" for="world-era">Time period or location (optional)</label><textarea class="world-compact-field" id="world-era" rows="3" aria-describedby="world-era-count"></textarea><span class="world-counter" id="world-era-count">0 / 1,000 words</span></div>
              <div><label class="world-label" for="world-idea">Adventure idea (optional)</label><textarea id="world-idea" rows="5" aria-describedby="world-idea-count" placeholder="What kind of original adventure would you like?"></textarea><span class="world-counter" id="world-idea-count">0 / 1,000 words</span></div>
              <div><label class="world-label" for="world-focus">Extra canon topics (optional)</label><textarea id="world-focus" rows="4" aria-describedby="world-focus-count world-focus-help" placeholder="Names, places, factions — separate with commas or new lines"></textarea><span class="world-counter" id="world-focus-count">0 / 1,000 words</span><p class="world-muted" id="world-focus-help">Leave blank for automatic research. The first 3 short public topics are searched initially; all notes are saved locally. Recognized additional topics may be looked up while reading if background lookup is enabled.</p></div>
              <label class="world-check"><input id="world-ai-opening" type="checkbox" checked><span>Use local KoboldCPP to write the opening (one AI request)</span></label>
              <label class="world-check"><input id="world-auto-lore" type="checkbox" checked><span>Look up recognized canon names in the background while reading (supported worlds)</span></label>
            </fieldset>
            <div id="world-result" role="status" aria-live="polite"></div>
            <div class="world-actions"><button type="button" id="world-start" class="world-button">Research &amp; start</button><button id="world-offline-start" type="button" class="world-button world-subtle hidden">Start without online lore</button></div>
            <p class="world-muted" style="margin-top:10px">Reference excerpts and links are saved in world lore. The adventure is original, not a reconstruction of the published story.</p>
          </div>
        </div>
      </div>
    </div>
    <div id="world-sources-modal" class="hidden" role="dialog" aria-modal="true" aria-labelledby="world-sources-title">
      <div class="world-panel"><header class="world-top"><h2 id="world-sources-title">Story lore sources</h2><button id="world-sources-close" class="world-button world-subtle">Close</button></header>
      <div class="world-scroll"><p class="world-muted">References retrieved for this story. Community wikis may be incomplete or contain spoilers.</p><p id="world-source-info" class="world-muted my-3" role="status"></p><div id="world-source-topic-controls" class="hidden"><label class="world-label" for="world-source-topic">Find more canon lore (optional)</label><div class="world-catalog-controls"><input id="world-source-topic" maxlength="100" placeholder="Character or location name"><button id="world-source-search" class="world-button">Add reference</button></div></div><div id="world-sources-list"></div></div></div>
    </div>
    <!-- AI Story Architect: Wizard for generating stories from a concept prompt -->''')
# Persist metadata at both narrative and story level, and keep source fields on static entries.
sub('static_entries: safeStaticEntries,\n                        worldMap: narrativeWorldMap,','''static_entries: safeStaticEntries,
                        world_discovery: JSON.parse(JSON.stringify(currentState.world_discovery || null)),
                        worldMap: narrativeWorldMap,''')
sub('freshStory.static_entries = safeStaticEntries; // Sync Knowledge','''freshStory.static_entries = safeStaticEntries; // Sync Knowledge
                        if(currentState.world_discovery) freshStory.world_discovery=JSON.parse(JSON.stringify(currentState.world_discovery));''')
# Prefetch after visible response is committed; never wait on online references for the current turn.
sub("this.startStreamingResponse(targetId, responseText, 'neutral', targetMessageIndex, [], thinkingText);","""this.startStreamingResponse(targetId, responseText, 'neutral', targetMessageIndex, [], thinkingText);
                    if (targetMessageIndex===null && state.world_discovery?.auto) {
                        WorldDiscovery.prefetch(String(userMessage||'')+' '+String(responseText||''),state).catch(()=>{});
                    }""")
p.write_text(s,encoding='utf-8')
print('PASS: World Discovery UI, source attribution and background reference integration installed')
