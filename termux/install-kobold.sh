#!/data/data/com.termux/files/usr/bin/bash
# Run only in Termux on Android. Installs the official KoboldCPP source
# and a small Gemma 3 1B model without exposing your phone to the LAN.
set -euo pipefail

if [ "$(uname -o)" != "Android" ] || [ -z "${PREFIX:-}" ]; then
  echo 'Run this script in Termux on Android, not on a PC.' >&2
  exit 1
fi

ROOT="$HOME/ellipsislm-local"
MODEL="$ROOT/models/gemma-3-1b-it-Q4_K_M.gguf"
MODEL_URL="https://huggingface.co/ggml-org/gemma-3-1b-it-GGUF/resolve/main/gemma-3-1b-it-Q4_K_M.gguf"
mkdir -p "$ROOT/models"
cd "$ROOT"
echo 'This will install development packages, build KoboldCPP, and download a model.'
echo 'Use Wi-Fi, leave several GB of storage free, and keep Termux open.'
read -r -p 'Continue? [y/N] ' answer
case "$answer" in y|Y|yes|YES) ;; *) echo 'Canceled.'; exit 0;; esac
pkg update
# Termux is rolling-release: keep the C++ runtime and compiler in sync.
pkg upgrade -y
pkg install -y git wget python clang make openssl curl libc++ libandroid-spawn
# Official build guide: https://github.com/LostRuins/koboldcpp#compiling-on-android-termux-installation
if [ ! -d "$ROOT/koboldcpp/.git" ]; then
  git clone --depth 1 --branch concedo https://github.com/LostRuins/koboldcpp.git "$ROOT/koboldcpp"
fi
cd "$ROOT/koboldcpp"
# Termux provides spawn.h and posix_spawn via libandroid-spawn. Preserve upstream build flags.
LDFLAGS="${LDFLAGS:-} -L$PREFIX/lib -landroid-spawn" make -j 2
if [ ! -s "$MODEL" ]; then
  wget --continue --output-document="$MODEL.part" "$MODEL_URL"
  mv "$MODEL.part" "$MODEL"
fi
# Check the GGUF magic, not a downloaded HTML error response.
python - "$MODEL" <<'PY'
import sys
with open(sys.argv[1], 'rb') as f:
    if f.read(4) != b'GGUF':
        raise SystemExit('Model is not a valid GGUF file; remove it and rerun.')
PY
cat > "$HOME/start-ellipsislm-kobold.sh" <<'START'
#!/data/data/com.termux/files/usr/bin/bash
set -e
cd "$HOME/ellipsislm-local/koboldcpp"
LD_LIBRARY_PATH="$PREFIX/lib" exec python koboldcpp.py --model "$HOME/ellipsislm-local/models/gemma-3-1b-it-Q4_K_M.gguf" --host 127.0.0.1 --port 5001 --contextsize 4096 --threads 4
START
chmod +x "$HOME/start-ellipsislm-kobold.sh"
echo 'KoboldCPP installed. Launch it any time with: bash ~/start-ellipsislm-kobold.sh'
echo 'Leave Termux running, then select Local KoboldCPP in EllipsisLM.'
bash "$HOME/start-ellipsislm-kobold.sh"
