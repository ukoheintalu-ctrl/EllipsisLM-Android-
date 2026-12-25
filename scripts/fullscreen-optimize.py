#!/usr/bin/env python3
"""Native status bar / text tap wiring, after the Graphite and action recovery patches."""
from pathlib import Path
import sys
p=Path(sys.argv[1]);s=p.read_text(encoding='utf-8')
def replace(old,new):
 global s
 assert s.count(old)==1,(old[:90],s.count(old))
 s=s.replace(old,new,1)
replace('<script src="./android-free.js"></script>','<script src="./android-free.js"></script>\n    <script src="./reading-screen.js" defer></script>')
replace('<div class="relative" id="hamburger-menu-button-container">','''<button type="button" class="graphite-nav-button" id="reading-fullscreen-button" aria-label="Fullscreen reading" title="Fullscreen reading" aria-pressed="false"><svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg></button>
                <div class="relative" id="hamburger-menu-button-container">''')
replace('''<span id="version-hint-${index}" class="text-[12px] text-gray-500 ml-2 select-none self-center" title="Click bubble to view ${msg.versions.length} versions">v${(msg.currentVersion || 0) + 1}/${msg.versions.length}</span>''','''<button type="button" id="version-hint-${index}" class="reader-version-button text-[12px] text-gray-500 ml-2 select-none self-center" onclick="NarrativeController.cycleMessageVersion(${index})" title="Cycle saved response versions" aria-label="Cycle saved response versions">v${(msg.currentVersion || 0) + 1}/${msg.versions.length}</button>''')
replace('''<div class="bubble-body rounded-lg px-3 py-2 cursor-pointer transition-all duration-200 relative" 
                     style="${DOM.unsafe(bubbleStyle)}" 
                     onclick="NarrativeController.cycleMessageVersion(${index})"
                     title="${hasVersions ? 'Click to cycle versions' : ''}">''','''<div class="bubble-body rounded-lg px-3 py-2 transition-all duration-200 relative" 
                     style="${DOM.unsafe(bubbleStyle)}">''')
replace("MobileAgents.publicMessages(state.chat_history).slice(-4)","MobileAgents.recentPublic(state.chat_history,4)")
# Styles are isolated from the existing Graphite theme and preserve authored text selection.
s=s.replace('</head>','''<style>
 #reading-fullscreen-button[hidden]{display:none!important}
 #reading-fullscreen-button[aria-pressed="true"]{color:#8cb7c9;background:#303e48}
 button[id^="version-hint-"]{min-height:36px;padding:4px 8px;border:1px solid #454c52;border-radius:4px}
 html[data-reading-fullscreen="true"] body.layout-vertical #main-header{padding-top:6px}
 @media(max-width:355px){html #mobile-story-title-overlay{font-size:15px;padding-inline:3px}}
 </style>\n</head>''')
p.write_text(s,encoding='utf-8')
print('PASS: native fullscreen action, safe tap area, explicit version control and bounded speaker history wired.')
