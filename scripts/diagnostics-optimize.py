#!/usr/bin/env python3
"""Wire the isolated Android diagnostics into the Graphite interface."""
from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text(encoding="utf-8")
def replace(old,new):
    global s
    if s.count(old)!=1:
        raise RuntimeError(f"Expected one diagnostics anchor {old[:80]!r}, found {s.count(old)}")
    s=s.replace(old,new,1)
replace('<script src="./reader-desk.js"></script>','<script src="./reader-desk.js"></script>\n    <script src="./diagnostics.js"></script>')
replace('<link rel="stylesheet" href="./graphite.css">','<link rel="stylesheet" href="./graphite.css">\n<link rel="stylesheet" href="./diagnostics.css">')
icon='<svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l3-7 4 14 3-7h4M3 4v16h18"/></svg>'
anchor='<div class="graphite-menu-section border-t border-gray-700">Global Settings\n                        </div>'
replace(anchor,anchor+'\n                        <button type="button" id="diagnostics-menu" onclick="AppController.toggleMobileMenu(); Diagnostics.open();">'+icon+'<span>Diagnostics &amp; Testing</span></button>')
# The same entry is also accessible from the desktop and mobile Model settings.
anchor='<div id="koboldcpp-settings">'
replace(anchor,'<div class="my-3 p-3 rounded-lg bg-gray-800 border border-gray-700"><button type="button" id="diagnostics-settings" class="w-full bg-gray-700 hover:bg-gray-600 rounded-lg px-3 py-3 text-white font-semibold" onclick="Diagnostics.open()">Diagnostics &amp; Testing</button><p class="mt-2 text-xs text-gray-400">Run local health checks and export a private test report.</p></div>\n            '+anchor)
p.write_text(s,encoding="utf-8")
print("PASS: Diagnostics linked from mobile menu and Model settings; original story controls retained.")
