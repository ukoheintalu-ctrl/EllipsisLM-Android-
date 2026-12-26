#!/data/data/com.termux/files/usr/bin/bash
# EllipsisLM 3.4: three allowlisted, checksum-pinned local GGUF profiles.
set -euo pipefail
if [ "$(uname -o)" != "Android" ] || [ -z "${PREFIX:-}" ]; then
  echo 'Run this script in Termux on Android, not a PC.' >&2; exit 1
fi
ROOT="$HOME/ellipsislm-local"
profile="${1:-}"
if [ -z "$profile" ]; then
  printf '%s\n' 'Choose local model (one at a time):' '1) Fast — Qwen2.5 3B (~2.1 GB)' '2) Balanced — Qwen3 4B Instruct 2507 (~2.5 GB)' '3) Storytelling — Stheno 8B v3.2 (~4.92 GB, noncommercial license)'
  read -r -p 'Select 1/2/3: ' choice
  case "$choice" in 1) profile=fast;; 2) profile=balanced;; 3) profile=storytelling;; *) echo 'Cancelled.'; exit 0;; esac
fi
case "$profile" in
  fast)
    FILE=qwen2.5-3b-instruct-q4_k_m.gguf
    MODEL_URL=https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/cc1e68eea5f05f88f41a6de1fc73110178f23715/qwen2.5-3b-instruct-q4_k_m.gguf
    MODEL_SHA=626b4a6678b86442240e33df819e00132d3ba7dddfe1cdc4fbb18e0a9615c62d
    SIZE='2.1 GB';;
  balanced)
    FILE=Qwen3-4B-Instruct-2507-Q4_K_M.gguf
    MODEL_URL=https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/resolve/18727206c51467496bfba014368bd0a30e97f411/Qwen3-4B-Instruct-2507-Q4_K_M.gguf
    MODEL_SHA=3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597
    SIZE='2.5 GB';;
  storytelling)
    FILE=L3-8B-Stheno-v3.2-Q4_K_M.gguf
    MODEL_URL=https://huggingface.co/bartowski/L3-8B-Stheno-v3.2-GGUF/resolve/dcf7446b0049ee524188ea0b15bd9a5e24cd889b/L3-8B-Stheno-v3.2-Q4_K_M.gguf
    MODEL_SHA=8e98c1953f9c04e060fd9640bbe866685c844363a2360f09099b79c6c9195fc4
    SIZE='4.92 GB';;
  *) echo 'Valid profiles: fast, balanced, storytelling.' >&2; exit 1;;
esac
context="${2:-4096}"
case "$context" in 4096|8192|16384|32768) ;; *) echo 'Context must be 4096, 8192, 16384 or 32768.' >&2; exit 1;; esac
if [ "$profile" = storytelling ] && [ "$context" -gt 8192 ]; then echo 'Stheno is limited to 8192 by this launcher. Use Qwen for larger contexts.' >&2; exit 1; fi
MODEL="$ROOT/models/$FILE"
echo "Selected: $profile — $FILE (~$SIZE). Only this model will download."
echo 'Use Wi-Fi, leave enough storage (at least 7 GB free for Stheno), and keep Termux open. No old models or stories are deleted.'
if [ "$profile" = storytelling ]; then
  echo 'Stheno is licensed CC-BY-NC-4.0; this profile is for personal/noncommercial use.'
fi
echo 'Stop the previous KoboldCPP server first (Ctrl+C in its Termux session).'
read -r -p 'Continue? [y/N] ' answer
case "$answer" in y|Y|yes|YES) ;; *) echo 'Canceled.'; exit 0;; esac
if command -v curl >/dev/null && curl -fsS --connect-timeout 2 --max-time 4 http://127.0.0.1:5001/v1/models >/dev/null 2>&1; then
  echo 'A KoboldCPP server is already running. Stop it and rerun this script.' >&2; exit 1
fi
mkdir -p "$ROOT/models"
if [ ! -f "$ROOT/koboldcpp/koboldcpp.py" ] || ! find "$ROOT/koboldcpp" -maxdepth 2 -name '*koboldcpp*.so' -size +0c -print -quit | grep -q .; then
  pkg update
  pkg upgrade -y
  pkg install -y git wget python clang make openssl curl libc++ libandroid-spawn
  if [ ! -d "$ROOT/koboldcpp/.git" ]; then
    git clone --depth 1 --branch concedo https://github.com/LostRuins/koboldcpp.git "$ROOT/koboldcpp"
  fi
  cd "$ROOT/koboldcpp"
  LDFLAGS="${LDFLAGS:-} -L$PREFIX/lib -landroid-spawn" make -j 2
fi
if ! command -v wget >/dev/null; then pkg install -y wget; fi
verify() { printf '%s  %s\n' "$MODEL_SHA" "$1" | sha256sum -c --status; }
if [ -e "$MODEL" ]; then
  if ! verify "$MODEL"; then echo "Invalid existing model: $MODEL. Move it aside and rerun." >&2; exit 1; fi
else
  wget --continue --output-document="$MODEL.part" "$MODEL_URL"
  if ! verify "$MODEL.part"; then echo 'Download failed SHA-256 verification. Remove the corrupt .part file and retry.' >&2; exit 1; fi
  mv "$MODEL.part" "$MODEL"
fi
# Mark a verified download, and protect the existing launcher until success.
printf '%s\n' "$MODEL_SHA" > "$MODEL.verified.new"
mv "$MODEL.verified.new" "$MODEL.verified"
cat > "$HOME/start-ellipsislm-kobold.sh.new" <<'LAUNCH'
#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
ROOT="$HOME/ellipsislm-local"
profile="${1:-$(cat "$ROOT/active-profile" 2>/dev/null || echo fast)}"
case "$profile" in
  fast) FILE=qwen2.5-3b-instruct-q4_k_m.gguf; SHA=626b4a6678b86442240e33df819e00132d3ba7dddfe1cdc4fbb18e0a9615c62d;;
  balanced) FILE=Qwen3-4B-Instruct-2507-Q4_K_M.gguf; SHA=3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597;;
  storytelling) FILE=L3-8B-Stheno-v3.2-Q4_K_M.gguf; SHA=8e98c1953f9c04e060fd9640bbe866685c844363a2360f09099b79c6c9195fc4;;
  *) echo 'Valid profiles: fast, balanced, storytelling.' >&2; exit 1;;
esac
context="${2:-$(cat "$ROOT/context-$profile" 2>/dev/null || echo 4096)}"
case "$context" in 4096|8192|16384|32768) ;; *) echo 'Context must be 4096, 8192, 16384 or 32768.' >&2; exit 1;; esac
if [ "$profile" = storytelling ] && [ "$context" -gt 8192 ]; then echo 'Stheno is limited to 8192 by this launcher. Use Qwen for larger contexts.' >&2; exit 1; fi
MODEL="$ROOT/models/$FILE"
if [ ! -s "$MODEL" ] || [ "$(cat "$MODEL.verified" 2>/dev/null || true)" != "$SHA" ]; then
  echo "Profile $profile has not been installed and verified. Run the new setup script with $profile first." >&2; exit 1
fi
if command -v curl >/dev/null && curl -fsS --connect-timeout 2 --max-time 4 http://127.0.0.1:5001/v1/models >/dev/null 2>&1; then
  echo 'Another model is running. Stop it with Ctrl+C before switching.' >&2; exit 1
fi
printf '%s\n' "$profile" > "$ROOT/active-profile.new"; mv "$ROOT/active-profile.new" "$ROOT/active-profile"
printf '%s\n' "$context" > "$ROOT/context-$profile"
cd "$ROOT/koboldcpp"
echo "Starting $profile — $FILE, $context context, ${ELLIPSIS_THREADS:-4} CPU threads."
LD_LIBRARY_PATH="$PREFIX/lib" exec python koboldcpp.py --model "$MODEL" --host 127.0.0.1 --port 5001 --contextsize "$context" --threads "${ELLIPSIS_THREADS:-4}"
LAUNCH
chmod +x "$HOME/start-ellipsislm-kobold.sh.new"
mv "$HOME/start-ellipsislm-kobold.sh.new" "$HOME/start-ellipsislm-kobold.sh"
# Recognize the original verified 3.2 download on first migration without fetching it again.
OLD="$ROOT/models/qwen2.5-3b-instruct-q4_k_m.gguf"
if [ "$profile" != fast ] && [ -s "$OLD" ] && [ ! -f "$OLD.verified" ]; then
  if printf '%s  %s\n' '626b4a6678b86442240e33df819e00132d3ba7dddfe1cdc4fbb18e0a9615c62d' "$OLD" | sha256sum -c --status; then
    printf '%s\n' '626b4a6678b86442240e33df819e00132d3ba7dddfe1cdc4fbb18e0a9615c62d' > "$OLD.verified"
  fi
fi
echo "Verified $profile installed. Restart with: bash ~/start-ellipsislm-kobold.sh $profile $context"
echo 'Keep Termux running, then select Local KoboldCPP in EllipsisLM.'
bash "$HOME/start-ellipsislm-kobold.sh" "$profile" "$context"
