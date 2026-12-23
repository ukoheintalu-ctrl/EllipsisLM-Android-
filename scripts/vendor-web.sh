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
p=Path('index.html'); s=p.read_text()
for old,new in {
 'https://cdn.tailwindcss.com':'./vendor/tailwind.js',
 'https://cdn.jsdelivr.net/npm/jszip/dist/jszip.min.js':'./vendor/jszip.min.js',
 'https://cdn.jsdelivr.net/npm/marked/marked.min.js':'./vendor/marked.min.js',
 'https://cdnjs.cloudflare.com/ajax/libs/pako/2.1.0/pako.min.js':'./vendor/pako.min.js'
}.items():
    s=s.replace('src="'+old+'"','src="'+new+'"',1)
p.write_text(s)
PY
# Preserve the third-party license comments in the downloaded distributions.
