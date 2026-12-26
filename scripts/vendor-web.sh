#!/usr/bin/env bash
# Run before Android packaging; core UI libraries will then work without internet.
set -euo pipefail
cd "$(dirname "$0")/../app/src/main/assets"
if [ ! -f index.html ]; then gzip -dc index.html.gz > index.html; fi
# Android asset merger strips the .gz suffix; keep only the extracted HTML.
rm -f index.html.gz
mkdir -p vendor
curl --fail --location --retry 2 'https://cdn.tailwindcss.com/3.4.17' -o vendor/tailwind.js
curl --fail --location --retry 2 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js' -o vendor/jszip.min.js
curl --fail --location --retry 2 'https://cdnjs.cloudflare.com/ajax/libs/marked/15.0.12/marked.min.js' -o vendor/marked.min.js
curl --fail --location --retry 2 'https://cdnjs.cloudflare.com/ajax/libs/pako/2.1.0/pako.min.js' -o vendor/pako.min.js
python3 - <<'PY'
from pathlib import Path
import json
p=Path('index.html'); s=p.read_text(encoding='utf-8')
# The upstream single-file engine contains UTF-8 bytes misdecoded as Windows-1252.
# Correct the observed sequences, rather than re-encoding valid Unicode text.
repair_map = json.loads(r'''{"\u00c2\u00b2":"\u00b2","\u00c2\u00b7":"\u00b7","\u00c3\u00a9":"\u00e9","\u00c3\u2030":"\u00c9","\u00e2\u009d\u0152":"\u274c","\u00e2\u0153\u00a6":"\u2726","\u00e2\u0153\u00a8":"\u2728","\u00e2\u0153\u201c":"\u2713","\u00e2\u0153\u2022":"\u2715","\u00e2\u0153\u2026":"\u2705","\u00e2\u0161\u00a1":"\u26a1","\u00e2\u2013\u00bc":"\u25bc","\u00e2\u2014\u008f":"\u25cf","\u00e2\u201d\u201d":"\u2514","\u00e2\u201d\u20ac":"\u2500","\u00e2\u2020\u0090":"\u2190","\u00e2\u2020\u2019":"\u2192","\u00e2\u2030\u02c6":"\u2248","\u00e2\u20ac\u009d":"\u201d","\u00e2\u20ac\u00a2":"\u2022","\u00e2\u20ac\u00a6":"\u2026","\u00e2\u20ac\u0153":"\u201c","\u00e2\u20ac\u201c":"\u2013","\u00e2\u20ac\u201d":"\u2014","\u00e2\u20ac\u2122":"\u2019","\u00ef\u00b8\u008f":"\ufe0f","\u00f0\u0178\u017d\u00a8":"\ud83c\udfa8","\u00f0\u0178\u017d\u00b2":"\ud83c\udfb2","\u00f0\u0178\u2013\u00a5":"\ud83d\udda5","\u00f0\u0178\u2013\u00bc":"\ud83d\uddbc"}''')
for broken, correct in repair_map.items():
    s = s.replace(broken, correct)
# Old saves may still contain the original demo's corrupted text. Repair at render
# time, without changing the saved data or interpreting text as HTML.
marker = "            sanitizeModelResponse(text) {\n"
guard = marker + "                if (!text || typeof text !== 'string') return text;\n"
helper = """            repairTextEncoding(text) {
                if (typeof text !== 'string') return text;
                const replacements = %s;
                for (const [broken, correct] of Object.entries(replacements)) {
                    if (text.includes(broken)) text = text.split(broken).join(correct);
                }
                return text;
            },

""" % json.dumps(repair_map, ensure_ascii=True)
if '            repairTextEncoding(text) {' not in s:
    if s.count(guard) != 1:
        raise RuntimeError('Expected model response sanitizer not found')
    s = s.replace(guard, helper + guard + "                text = UTILITY.repairTextEncoding(text);\n", 1)
    original = "marked.parse(scenario.message || '*(No message)*')"
    if s.count(original) != 1:
        raise RuntimeError('Expected scenario renderer not found')
    s = s.replace(original, "marked.parse(UTILITY.repairTextEncoding(scenario.message || '*(No message)*'))", 1)
    original = "marked.parse(scenarioEntry.content)"
    if s.count(original) != 1:
        raise RuntimeError('Expected intro renderer not found')
    s = s.replace(original, "marked.parse(UTILITY.repairTextEncoding(scenarioEntry.content))", 1)
    s = s.replace("scenarioEntry.content.replace(/\\n/g, '<br>')", "UTILITY.repairTextEncoding(scenarioEntry.content).replace(/\\n/g, '<br>')", 1)
if 'Hearthstone Inn \u2014 a squat' not in s or any(bad in s for bad in repair_map):
    raise RuntimeError('Demo text encoding repair failed')
print('PASS: demo and bundled text encoding repaired; saved-message display repair installed')
for old,new in {
 'https://cdn.tailwindcss.com':'./vendor/tailwind.js',
 'https://cdn.jsdelivr.net/npm/jszip/dist/jszip.min.js':'./vendor/jszip.min.js',
 'https://cdn.jsdelivr.net/npm/marked/marked.min.js':'./vendor/marked.min.js',
 'https://cdnjs.cloudflare.com/ajax/libs/pako/2.1.0/pako.min.js':'./vendor/pako.min.js'
}.items():
    s=s.replace('src="'+old+'"','src="'+new+'"',1)
p.write_text(s, encoding='utf-8')
PY
# Preserve the third-party license comments in the downloaded distributions.

# Android reading profiles, touch discovery and one-tap import.
python3 ../../../../scripts/mobile-optimize.py index.html

# World Discovery: online references + original local adventures.
python3 ../../../../scripts/world-optimize.py index.html

# Reader turn completion + mobile choose-your-own-adventure.
python3 ../../../../scripts/reader-optimize.py index.html

# Independent agents, local inference scheduler, and context tool compatibility.
python3 ../../../../scripts/agent-optimize.py index.html

# Generation settings and master orchestration across all Android profiles.
python3 ../../../../scripts/generation-optimize.py index.html

# Persistent local story memory and context-aware progression.
python3 ../../../../scripts/memory-optimize.py index.html



# Offline story toolbox: search, pinned facts, guided retry, checkpoint copies.
python3 ../../../../scripts/reader-desk-optimize.py index.html

# Final original graphite UI theme; all generation and data patches precede it.
python3 ../../../../scripts/graphite-theme.py index.html

# Isolated on-device diagnostics and privacy-safe performance reports.
python3 ../../../../scripts/diagnostics-optimize.py index.html
python3 ../../../../scripts/reader-performance-optimize.py index.html
python3 ../../../../scripts/action-recovery-optimize.py index.html
python3 ../../../../scripts/fullscreen-optimize.py index.html
python3 ../../../../scripts/story-quality-optimize.py index.html
python3 ../../../../scripts/story-state-optimize.py index.html
python3 ../../../../scripts/mobile-3b-optimize.py index.html
python3 ../../../../scripts/local-profiles-optimize.py index.html
python3 ../../../../scripts/context34-optimize.py index.html

# Exercise all regression suites against the fully assembled app.
node ../../../../tests/mobile-edition.test.cjs index.html
node ../../../../tests/world-discovery.test.cjs index.html
node ../../../../tests/reader-flow.test.cjs index.html
node ../../../../tests/agents.test.cjs index.html
node ../../../../tests/generation.test.cjs index.html
node ../../../../tests/generation-transport.test.cjs index.html
node ../../../../tests/story-memory.test.cjs index.html
node ../../../../tests/memory-transport.test.cjs index.html
node ../../../../tests/story-progression.test.cjs index.html
node ../../../../tests/reader-desk.test.cjs index.html
node ../../../../tests/graphite-theme.test.cjs index.html
node ../../../../tests/diagnostics.test.cjs index.html
node ../../../../tests/choice-performance.test.cjs index.html
node ../../../../tests/progression-scheduler.test.cjs index.html
node ../../../../tests/fullscreen-performance.test.cjs index.html

node ../../../../tests/story-quality.test.cjs index.html
node ../../../../tests/free-policy.test.cjs index.html
node ../../../../tests/mobile-3b.test.cjs index.html
node ../../../../tests/local-model-launcher.test.cjs index.html
node ../../../../tests/context34.test.cjs index.html
