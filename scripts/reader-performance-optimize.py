#!/usr/bin/env python3
"""Android 2.4: route foreground intent before saving, bound auxiliary prompts,
and eliminate empty hidden image sources that trigger WebView resource errors."""
from pathlib import Path
import sys,re
p=Path(sys.argv[1]);s=p.read_text(encoding='utf-8')
def replace(old,new):
 global s
 if s.count(old)!=1:raise RuntimeError('Expected unique anchor: '+repr(old[:100])+' got '+str(s.count(old)))
 s=s.replace(old,new,1)
replace('            async handlePrimaryAction() {\n', '            async handlePrimaryAction() {\n                MobileAgents.noteInteraction();\n')
replace('            async sendMessage() {\n                ReaderFlow.cancelChoices();','            async sendMessage() {\n                MobileAgents.noteInteraction();\n                ReaderFlow.cancelChoices();')
replace('            async handleRegen() {\n','            async handleRegen() {\n                MobileAgents.noteInteraction();\n')
# Do not auto-condense/delete long-term lore on local full mode.
replace("if (!MobileEdition.isFast(state)&&MobileAgents.current(key,'knowledge')) await this._checkAndCondenseLore();","if (state.apiProvider!=='koboldcpp'&&!MobileEdition.isFast(state)&&MobileAgents.current(key,'knowledge')) await this._checkAndCondenseLore();")
old='''const existingKnowledgeStr = (state.static_entries || [])
                    .map(e => `Title: ${e.title}\\nContent: ${e.content}`)
                    .join('\\n\\n').slice(0,MobileEdition.isFast(state)?1800:50000) || "No existing knowledge.";'''
new='''const existingKnowledgeStr = state.apiProvider==='koboldcpp'?MobileAgents.relevantLore(state.static_entries,transcript,2400):((state.static_entries || [])
                    .map(e => `Title: ${e.title}\\nContent: ${e.content}`)
                    .join('\\n\\n').slice(0,50000) || "No existing knowledge.");'''
replace(old,new)
# Real analyzer templates retain their instructions. Trim only input prose/state,
# and leave all user options independent.
replace('''                    const prompt = `You are an analysis engine. Analyze the TEXT.''','''                    if(state.apiProvider==='koboldcpp'){
                        text=MobileAgents.compactText(text,2400);
                        currentStateContext=MobileAgents.compactText(currentStateContext,1600);
                    }
                    const prompt = `You are an analysis engine. Analyze the TEXT.''')
replace("const staticLore = (state.static_entries || []).map(e => `${e.title}: ${e.content}`).join('\\n').slice(0,MobileEdition.isFast(state)?1600:50000);","const staticLore = state.apiProvider==='koboldcpp'?MobileAgents.relevantLore(state.static_entries,chars.map(c=>c.name).join(' '),2000):(state.static_entries || []).map(e => `${e.title}: ${e.content}`).join('\\n').slice(0,50000);")
# The three initially empty hidden images are given src only when real images exist.
s,n=re.subn(r'(<img\b[^>]*?)\s+src=""',r'\1',s,flags=re.I)
if n!=3:raise RuntimeError('Expected three empty image placeholders, got '+str(n))
p.write_text(s,encoding='utf-8')
print('PASS: early foreground intent, compact local background inputs, preserved lore, and empty image sources removed.')
