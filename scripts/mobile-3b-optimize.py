"""3.2 mobile-only model requirement and upgrade path (no saved-state migration)."""
from pathlib import Path
import sys
p=Path(sys.argv[1]);s=p.read_text()
old='The free setup builds KoboldCPP and a small Gemma 3 1B model. Keep Termux running.'
assert s.count(old)>=1
s=s.replace(old,'The free setup installs the required Qwen2.5 3B Instruct Q4_K_M model (about 2.1 GB) and reuses a working KoboldCPP installation. Stop the old Termux server before setup. Local inference requires this 3B model; the previous 1B model is blocked. Keep Termux running.')
old='''                        const url = config.koboldcpp_url || 'http://localhost:5001';
                        const res = await fetch(`${url}/v1/models`);
                        if (!res.ok) throw new Error("Local server not responding.");'''
assert s.count(old)==1
s=s.replace(old,'                        await AndroidFree.verifyLocalModel();',1)
s=s.replace('Local KoboldCPP (Termux · free)','Local KoboldCPP (3B required · free)')
p.write_text(s)
