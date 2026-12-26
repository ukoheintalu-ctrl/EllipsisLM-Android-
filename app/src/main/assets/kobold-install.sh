#!/data/data/com.termux/files/usr/bin/bash
# EllipsisLM 3.2: install the pinned, official Qwen2.5 3B model.
# Updates an existing working Termux installation without rebuilding it.
set -euo pipefail
if [ "$(uname -o)" != "Android" ] || [ -z "${PREFIX:-}" ]; then
  echo 'Run this script in Termux on Android, not a PC.' >&2; exit 1
fi
ROOT="$HOME/ellipsislm-local"
MODEL="$ROOT/models/qwen2.5-3b-instruct-q4_k_m.gguf"
MODEL_URL="https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/cc1e68eea5f05f88f41a6de1fc73110178f23715/qwen2.5-3b-instruct-q4_k_m.gguf"
MODEL_SHA="626b4a6678b86442240e33df819e00132d3ba7dddfe1cdc4fbb18e0a9615c62d"
echo 'EllipsisLM 3.2 requires the Qwen2.5 3B Instruct Q4_K_M model (~2.1 GB).'
echo 'Use Wi-Fi and keep at least 5 GB storage free. Existing stories and the old model are not deleted.'
echo 'Stop the previous KoboldCPP server first (Ctrl+C in its Termux session).'
read -r -p 'Continue? [y/N] ' answer
case "$answer" in y|Y|yes|YES) ;; *) echo 'Canceled.'; exit 0;; esac
if command -v curl >/dev/null && curl -fsS --connect-timeout 2 --max-time 4 http://127.0.0.1:5001/api/v1/model >/dev/null 2>&1; then
  echo 'A KoboldCPP server is already running. Stop it and rerun this script.' >&2; exit 1
fi
mkdir -p "$ROOT/models"
# Keep the already working binary, compiler and libraries unchanged on an upgrade.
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
  if ! verify "$MODEL.part"; then echo "Download failed SHA-256 verification. Remove the corrupt .part file and retry." >&2; exit 1; fi
  mv "$MODEL.part" "$MODEL"
fi
# Atomically replace just the launcher after a verified download, never the existing story data.
cat > "$HOME/start-ellipsislm-kobold.sh.new" <<'LAUNCH'
#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
MODEL="$HOME/ellipsislm-local/models/qwen2.5-3b-instruct-q4_k_m.gguf"
if [ ! -s "$MODEL" ]; then echo 'Required 3B model missing. Run the new installer.' >&2; exit 1; fi
cd "$HOME/ellipsislm-local/koboldcpp"
LD_LIBRARY_PATH="$PREFIX/lib" exec python koboldcpp.py --model "$MODEL" --host 127.0.0.1 --port 5001 --contextsize 4096 --threads "${ELLIPSIS_THREADS:-4}"
LAUNCH
chmod +x "$HOME/start-ellipsislm-kobold.sh.new"
mv "$HOME/start-ellipsislm-kobold.sh.new" "$HOME/start-ellipsislm-kobold.sh"
echo 'Verified Qwen2.5 3B installed. Launch anytime with: bash ~/start-ellipsislm-kobold.sh'
echo 'Keep Termux running, then select Local KoboldCPP in EllipsisLM.'
bash "$HOME/start-ellipsislm-kobold.sh"
