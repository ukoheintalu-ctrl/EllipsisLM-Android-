#!/usr/bin/env python3
"""Graphite: restyle the existing controls without changing generation or saved data.
Runs last, after all existing Android patches and toolbox integration.
"""
from pathlib import Path
import re,sys
p=Path(sys.argv[1]);s=p.read_text(encoding="utf-8")
def replace(old,new):
    global s
    if s.count(old)!=1:raise RuntimeError(f"Expected unique anchor {old[:95]!r}, got {s.count(old)}")
    s=s.replace(old,new,1)
def icon(path,cls=""):
    return '<svg class="'+cls+'" aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>'
I={
 'library':icon('M4 4h4v16H4z M10 4h4v16h-4z M16 5l3-1 4 15-3 1z'),
 'discover':icon('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z M15.8 8.2l-2.2 5.4-5.4 2.2 2.2-5.4z'),
 'menu':icon('M4 6h16M4 12h16M4 18h16'),
 'sources':icon('M5 4h10l4 4v12H5z M14 4v5h5 M8 13h8M8 16h6'),
 'person':icon('M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2'),
 'add-person':icon('M9 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM2 21v-2a5 5 0 0 1 5-5h4M17 9v8m-4-4h8'),
 'map':icon('M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16'),
 'knowledge':icon('M4 4h7v16H4zM13 4h7v16h-7zM7 8h1m8 0h1M7 12h1m8 0h1'),
 'refresh':icon('M5 8a8 8 0 0 1 13-3l3 3m0-5v5h-5M19 16a8 8 0 0 1-13 3l-3-3m0 5v-5h5'),
 'appearance':icon('M4 4h16v16H4z M4 9h16 M9 9v11'),
 'prompt':icon('M4 4h16v16H4zM8 9l3 3-3 3m5 0h3'),
 'model':icon('M8 6h8v12H8zM9 2v4m6-4v4M9 18v4m6-4v4M4 9h4m-4 6h4m8-6h4m-4 6h4'),
 'image':icon('M4 4h16v16H4zM4 17l5-5 4 4 3-3 4 4M15 8h.1'),
 'export':icon('M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4'),
 'toolbox':icon('M4 8h16v12H4zM9 8V5h6v3M4 12h16m-10 0v3h4v-3'),
 'journal':icon('M6 3h13v18H6z M6 7H3m3 5H3m3 5H3M10 8h5m-5 4h5m-5 4h3'),
 'stats':icon('M4 20h16M6 16v-4M12 16V4m6 12V8'),
 'send':icon('M4 4l16 8-16 8 3-8-3-8zM7 12h13'),
 'stop':icon('M6 6h12v12H6z'),
 'continue':icon('M5 5v14l11-7zM19 5v14'),
 'inbox':icon('M3 5h18v14H3zM3 6l9 7 9-7'),
 'close':icon('M6 6l12 12M18 6 6 18'),
}
replace('</style></head>','</style>\n<link rel="stylesheet" href="./graphite-palette.css">\n<link rel="stylesheet" href="./graphite.css">\n</head>')
# Move the same editable title node into the persistent mobile header.
title_start=s.index('        <div id="mobile-header-elements">')
title_end=s.index('        <!-- Main Content Area -->',title_start)
title=s[title_start:title_end].strip()
s=s[:title_start]+s[title_end:]
replace('<div id="mobile-header" class="justify-end items-center w-full">',
 '<div id="mobile-header" class="items-center w-full">\n'
 '                <button type="button" class="graphite-nav-button" data-action="open-modal" data-target="story-library-modal" aria-label="Story library" title="Story library">'+I['library']+'</button>\n'
 '                '+title+'\n'
 '                <button type="button" class="graphite-nav-button" onclick="WorldDiscovery.open()" aria-label="Discover worlds" title="Discover worlds">'+I['discover']+'</button>')
def change_button_svg(id,new_svg,extra=None):
    global s
    pattern=r'(<button\b[^>]*\bid="'+re.escape(id)+r'"[^>]*>)(.*?)(</button>)'
    matches=list(re.finditer(pattern,s,re.S))
    if len(matches)!=1:raise RuntimeError('Button not unique: '+id)
    m=matches[0];inner=m.group(2)
    if not re.search(r'<svg\b.*?</svg>',inner,re.S):raise RuntimeError('SVG missing: '+id)
    inner=re.sub(r'<svg\b.*?</svg>',lambda _:new_svg,inner,count=1,flags=re.S)
    opening=m.group(1)
    if extra:opening=extra(opening)
    s=s[:m.start()]+opening+inner+m.group(3)+s[m.end():]
change_button_svg('hamburger-menu-button',I['menu'],lambda t:re.sub(r'class="[^"]+"','class="graphite-nav-button"',t,count=1))
change_button_svg('primary-action-btn',I['send'],lambda t:t.replace('title="Send (Empty = AI Reply)"','aria-label="Send or generate next" title="Send (Empty = AI Reply)"'))
change_button_svg('upload-image-btn',I['image'],lambda t:t.replace('title="Upload Image (long press or right click for more)"','aria-label="Upload image" title="Upload Image (long press or right click for more)"'))
change_button_svg('dm-inbox-btn',I['inbox'],lambda t:t.replace('title="Text Messages"','aria-label="Text messages" title="Text Messages"'))
change_button_svg('regen-btn',I['refresh'],lambda t:t.replace('title="Regenerate"','aria-label="Regenerate response" title="Regenerate"'))
change_button_svg('bolt-btn',I['continue'],lambda t:t.replace('title="Continue writing..."','aria-label="Continue writing" title="Continue writing..."'))
# Update both runtime primary button icons with accessible labels, preserving handlers.
for fn,key,label in [('setButtonToSendMode','send','Send or generate next'),('setButtonToStopMode','stop','Stop generation')]:
    st=s.index('            '+fn+'() {')
    en=s.index('\n            },',st)
    chunk=s[st:en]
    chunk,n=re.subn(r'button\.innerHTML = DOM\.unsafe\(`<svg\b.*?</svg>`\);',lambda _:f'button.setAttribute("aria-label", "{label}");\n                button.innerHTML = DOM.unsafe(`{I[key]}`);',chunk,count=1,flags=re.S)
    if n!=1:raise RuntimeError('Runtime icon missing: '+fn)
    s=s[:st]+chunk+s[en:]
# Add distinct, straightforward action icons to existing menu rows.
menu_start=s.index('<div id="mobile-menu"')
menu_end=s.index('\n            </div>\n        </header>',menu_start)
menu=s[menu_start:menu_end]
for label,key in [('Story Library','library'),('Discover fictional worlds','discover'),('Story lore sources','sources'),('Generate Character','add-person'),('Characters','person'),('World Map','map'),('Knowledge','knowledge'),('Update Static','refresh'),('Appearance','appearance'),('Prompt','prompt'),('Model','model'),('Images','image'),('Export','export'),('User Personas','person')]:
    pattern=r'(>\s*)'+re.escape(label)+r'(\s*</(?:a|button)>)'
    menu,n=re.subn(pattern,lambda m:m.group(1)+I[key]+'<span>'+label+'</span>'+m.group(2),menu,count=1)
    if n!=1:raise RuntimeError('Menu label missing: '+label)
menu=menu.replace('class="px-4 py-2 text-gray-400 text-sm font-bold border-t border-gray-700"','class="graphite-menu-section border-t border-gray-700"')
s=s[:menu_start]+menu+s[menu_end:]
# Move Journal / Stats buttons from the story/page overlay to the existing toolbox rail.
start=s.index('                <!-- Stats Toggle Button -->')
end=s.index('                <!-- Scroll to Bottom Button',start)
old=s[start:end]
for ident in ['stats-toggle-btn','inventory-toggle-btn']:
    if old.count('id="'+ident+'"')!=1:raise RuntimeError('Missing reader action')
s=s[:start]+s[end:]
oldtool='<button type="button" id="reader-desk-trigger" hidden onclick="ReaderDesk.open()" aria-label="Open story toolbox">Story toolbox</button>'
rail='<div id="graphite-reader-rail">\n'
rail+=oldtool.replace('>Story toolbox</button>','>'+I['toolbox']+'<span>Story tools</span></button>')
rail+='<button type="button" id="inventory-toggle-btn" onclick="UIManager.toggleInventoryPanel()" class="hidden inventory-toggle-btn" aria-label="Open journal and inventory" title="Journal and inventory">'+I['journal']+'<span>Journal</span></button>\n'
rail+='<button type="button" id="stats-toggle-btn" onclick="NarrativeController.toggleStatsPanel()" class="hidden stats-toggle-btn" aria-label="Open character statistics" title="Character statistics">'+I['stats']+'<span>Stats</span></button>\n</div>'
replace(oldtool,rail)
# Retire the obsolete fade/widget logic; persistent input remains editable.
start=s.index('                // Mobile Title Fade Logic')
end=s.index('                // Update: Use NarrativeController for Chat Buttons',start)
s=s[:start]+'                // Graphite: the mobile title stays visible and editable.\n\n'+s[end:]
# The mobile input is still resizable, with room for its single control row.
replace('if (newHeight >= 60 && newHeight < (window.innerHeight - 100)) {','if (newHeight >= (document.body.classList.contains("layout-vertical")?116:60) && newHeight < (window.innerHeight - 100)) {')
# Add two offline fonts to the existing appearance field (existing saved preferences untouched).
replace('<select id="font-selector" class="w-full rounded-lg p-2">',
 '<select id="font-selector" class="w-full rounded-lg p-2">\n'
 """                            <option value="system-ui, -apple-system, 'Segoe UI', sans-serif">Device Sans (offline)</option>\n"""
 """                            <option value="Georgia, 'Times New Roman', serif">Book Serif (offline)</option>""")
# Default color choices for NEW stories only. Keep all saved fonts, text sizes and color preferences.
replace("font: \"'Inter', sans-serif\", backgroundImageURL: '', bubbleOpacity: 0.35,\n                    chatTextColor: '#cdc6b6'", "font: \"system-ui, -apple-system, 'Segoe UI', sans-serif\", backgroundImageURL: '', bubbleOpacity: 0.35,\n                    chatTextColor: '#e1e3e5'")
replace("md_h1_color: '#818cf8', md_h2_color: '#a5b4fc', md_h3_color: '#c7d2fe',","md_h1_color: '#84b8d0', md_h2_color: '#a4c7d9', md_h3_color: '#d3e2e9',")
p.write_text(s,encoding="utf-8")
# Remap only UI utility palette families. Keep warning/error/success colors and
# declared character colors/portraits untouched. Match dynamically rendered classes too.
neutral={50:'#f5f6f7',100:'#e9ebed',200:'#d7dade',300:'#c3c8ce',400:'#a9afb5',500:'#949ba2',600:'#626970',700:'#393d42',800:'#282b2e',900:'#191b1d',950:'#101113',}
text_neutral={**neutral,600:'#8c939a',700:'#6f767d',800:'#303337',900:'#151719',950:'#101113'}
accent={50:'#eef5f8',100:'#d9e8ef',200:'#bfd8e5',300:'#a8cddd',400:'#84b8d0',500:'#527f98',600:'#325d75',700:'#294c60',800:'#243b49',900:'#1d303b',950:'#15232b'}
def rgb(v):return tuple(int(v[i:i+2],16) for i in [1,3,5])
def color(v,alpha):
    if alpha is None:return v
    r,g,b=rgb(v);return f'rgba({r},{g},{b},{int(alpha)/100:g})'
def esc(v):return re.sub(r'([^a-zA-Z0-9_-])',r'\\\1',v)
source=s+'\n'+'\n'.join(f.read_text(encoding='utf-8',errors='replace') for f in p.parent.glob('*.js'))
rx=re.compile(r'(?<![\w/\\-])((?:(?:hover|focus|focus-visible|active|disabled|group-hover):)?(bg|text|border|ring|accent|from|via|to)-(gray|slate|zinc|neutral|indigo|teal)-(50|100|200|300|400|500|600|700|800|900|950)(?:/(\d{1,3}))?)(?![\w/\-])')
rules={}
for m in rx.finditer(source):
    token,kind,family,shade,opacity=m.groups();shade=int(shade)
    vals=accent if family in ('indigo','teal') else (text_neutral if kind=='text' else neutral)
    # Accent text is high contrast and never used as a dark primary background.
    val=color(vals[shade],opacity)
    if kind=='text' and family in ('indigo','teal') and shade>=500:val=color('#84b8d0',opacity)
    if kind=='bg' and family in ('indigo','teal') and shade==500:val=color('#346780',opacity)
    sel='html .'+esc(token)
    if ':' in token:
        variant=token.split(':',1)[0]
        if variant=='group-hover':sel='html .group:hover .'+esc(token)
        else:sel+=':'+variant
    prop={'bg':'background-color','text':'color','border':'border-color','ring':'--tw-ring-color','accent':'accent-color','to':'--tw-gradient-to','via':'--tw-gradient-via','from':'--tw-gradient-from'}[kind]
    if kind=='from':decl=f'{prop}:{val}!important;--tw-gradient-to:transparent;--tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)!important'
    elif kind=='via':decl=f'--tw-gradient-stops:var(--tw-gradient-from),{val},var(--tw-gradient-to)!important'
    else:decl=f'{prop}:{val}!important'
    rules[token]=f'{sel}{{{decl}}}'
(p.parent/'graphite-palette.css').write_text('/* Generated neutral and steel accent utilities. */\n'+'\n'.join(rules[k] for k in sorted(rules))+'\n',encoding='utf-8')
print(f'PASS: Graphite theme integrated; {len(rules)} utility colors, persistent header, original controls and actions.')
