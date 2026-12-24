#!/usr/bin/env python3
"""Integrate the offline Story Toolbox after the persistent memory patch."""
from pathlib import Path
import sys
p=Path(sys.argv[1]);s=p.read_text(encoding="utf-8")
def replace(old,new):
    global s
    if s.count(old)!=1: raise RuntimeError(f"Expected unique anchor {old[:90]!r}, got {s.count(old)}")
    s=s.replace(old,new,1)
replace('<script src="./story-memory.js"></script>', '<script src="./story-memory.js"></script>\n    <script src="./reader-desk.js"></script>\n    <style>\n.reader-desk{background:#121927;color:#e5e7eb;border:1px solid #536274;border-radius:16px;width:min(94vw,560px);max-width:94vw;max-height:88dvh;margin:auto;padding:0;box-shadow:0 12px 50px #0009;overflow:hidden}.reader-desk::backdrop{background:#080b13b8}.reader-desk header{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid #384354}.reader-desk h2{font-size:20px;font-weight:700;margin:0}.reader-desk p{font-size:13px;color:#b8c2d1;margin:6px 0;line-height:1.45}.reader-desk main{max-height:calc(88dvh - 83px);overflow:auto;padding:0 16px 16px;overscroll-behavior:contain}.reader-desk section{display:grid;gap:10px;padding:16px 0;border-bottom:1px solid #384354}.reader-desk label{font-size:16px;font-weight:600}.reader-desk input,.reader-desk textarea{width:100%;min-width:0;background:#1f2938;border:1px solid #546173;border-radius:9px;color:#f3f4f6;padding:10px;font-size:16px;box-sizing:border-box}.reader-desk textarea{resize:vertical;min-height:84px;line-height:1.4}.reader-desk button,#reader-desk-trigger{border-radius:8px;background:#34445b;color:#f3f4f6;font-weight:600;font-size:14px;padding:9px 12px;min-height:42px;text-align:center}.reader-desk button:disabled{opacity:.5}.reader-desk button:focus-visible,.reader-desk input:focus-visible,.reader-desk textarea:focus-visible{outline:2px solid #a5b4fc;outline-offset:2px}.reader-desk [hidden],#reader-desk-trigger[hidden]{display:none!important}.rd-row{display:flex;align-items:center;gap:8px}.rd-row input{flex:1}.rd-row span{flex:1;font-size:12px;color:#b8c2d1}.reader-desk #rd-hits{max-height:35dvh;overflow:auto;display:grid;gap:6px}.reader-desk .rd-hit{text-align:left;display:grid;gap:4px;background:#202b3c}.rd-hit span{font-size:13px;line-height:1.4;font-weight:400;white-space:pre-wrap;overflow-wrap:anywhere}.reader-desk #rd-status{color:#c7d2fe}.reader-desk #rd-regenerate,.reader-desk #rd-save{background:#4f46e5}#reader-desk-trigger{background:transparent;color:var(--chat-text-color,#cbd5e1);padding:4px 14px;min-height:34px;align-self:flex-end;font-size:12px}\n    </style>')
replace('            <!-- Response Options Container -->','            <button type="button" id="reader-desk-trigger" hidden onclick="ReaderDesk.open()" aria-label="Open story toolbox">Story toolbox</button>\n            <!-- Response Options Container -->')
replace("const chatWindow = document.getElementById('chat-window');\n\n\n                // 1. Empty State Check","const chatWindow = document.getElementById('chat-window');\n                ReaderDesk.syncButton();\n\n                // 1. Empty State Check")
replace("world_discovery: JSON.parse(JSON.stringify(currentState.world_discovery || null)),","world_discovery: JSON.parse(JSON.stringify(currentState.world_discovery || null)),\n                        reader_pins: typeof currentState.reader_pins==='string'?currentState.reader_pins:'',\n                        reader_checkpoint: currentState.reader_checkpoint?JSON.parse(JSON.stringify(currentState.reader_checkpoint)):null,")
# Avoid a scope error in Director-mode retry when its generation fails and keep
# the prior message visible. These are existing retry paths, not a second engine.
replace("this.RUNTIME.activeRequestAbortController = new AbortController();\n\n                    try {\n                        // Reconstruct winner objects", "this.RUNTIME.activeRequestAbortController = new AbortController();\n                    let targetIdx=null,originalContent=null;\n\n                    try {\n                        // Reconstruct winner objects")
replace("\n                        let targetIdx = state.chat_history.indexOf(lastAiMsg);","\n                        targetIdx = state.chat_history.indexOf(lastAiMsg);")
replace("let originalContent = null;\n                        if (targetIdx !== null)", "if (targetIdx !== null)")
# Both existing catch handlers referenced a non-existent UI function.
if s.count("UIManager.renderChatHistory(state.chat_history);")!=2:raise RuntimeError('Retry recovery anchors changed')
s=s.replace("UIManager.renderChatHistory(state.chat_history);","UIManager.renderChat();")
# The animated thinking indicator belongs in the DOM, not canonical history.
# Saving the placeholder used to destroy the original version.
for old in (
    "                        state.chat_history[targetMessageIndex].content = `${char ? char.name : 'Character'} is thinking...`;\n",
    "                                lastAiMsg.content = `${primarySpeaker.name} is thinking...`;\n",
):
    if old not in s:raise RuntimeError('Missing thinking placeholder anchor')
    s=s.replace(old,"")
# Director retry must use the history BEFORE the response being replaced.
replace('async _executeDirective(char, directive, userAction, state, signal, scratchpadResult = null, objectiveDescription = "")',
        'async _executeDirective(char, directive, userAction, state, signal, scratchpadResult = null, objectiveDescription = "", historyOverride = null)')
replace('const components=PromptBuilder.getPromptComponents(char.id);\n                const prompt=components?StoryMemory.attach(base,StoryMemory.meta(components,state,state.chat_history,',
        'const components=PromptBuilder.getPromptComponents(char.id,historyOverride);\n                const prompt=components?StoryMemory.attach(base,StoryMemory.meta(components,state,historyOverride||state.chat_history,')
replace('primarySpeaker, directive, lastUserContent, state,\n                            this.RUNTIME.activeRequestAbortController.signal\n                        );',
        'primarySpeaker, directive, lastUserContent, state,\n                            this.RUNTIME.activeRequestAbortController.signal, null, "", targetIdx===null?null:state.chat_history.slice(0,targetIdx)\n                        );')
p.write_text(s,encoding="utf-8")
print("PASS: story toolbox, narrative pin persistence, and retry recovery")
