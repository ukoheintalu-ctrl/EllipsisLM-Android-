# EllipsisLM Android — unofficial free-only port

This is an Android Studio / Gradle application project based on the supplied EllipsisLM v1.2.4 browser engine. It packages the engine with a native Android Activity, an app-private HTTPS virtual origin, native file selection/saving, and Android Text-to-speech. It does not depend on the previously hosted EllipsisLM website.

**Build status:** Android APK compilation, Android lint, frontend tests, APK signature verification and checksum validation passed in [GitHub Actions run 51378644274](https://github.com/ukoheintalu-ctrl/EllipsisLM-Android-/actions/runs/51378644274). The app has not yet been installed or tested on an actual Android phone. The workflow artifact contains a signed debug APK.

## Build the APK for free

1. This repository is public by the owner's choice. Never commit personal stories, private settings, or API keys.
2. The engine is stored as a compressed index.html.gz; the build unpacks it automatically. No API keys or personal stories are bundled.
3. In repository Actions, run **Build EllipsisLM Android APK**. A push to main/master is also configured to start the build unless only docs changed. Use the included free Actions allowance only and set a zero-spending limit before starting. The standard GitHub-hosted runner in this public repository can build without a paid plan.
4. Download the `EllipsisLM-Android` workflow artifact and extract the ZIP. It is a test build; sign with the permanent key before installing as a release update (see below).
5. The workflow invokes Android SDK 35, Gradle 8.9, Java 17, Android lint and APK signature verification. It saves the APK's SHA-256 hash beside the APK.

**Android 1.7 and later:** The app ID remains `org.ellipsislm.mobile`, and the Android version code increases monotonically. Official update APKs must use the single owner-controlled private release key; its expected public certificate digest is in `release-certificate-sha256.txt`. A build using the ephemeral debug key is a test build, not an update to a release. To sign locally, use `bash scripts/sign-release.sh` with `ELLIPSIS_KEYSTORE` and `ELLIPSIS_KEY_PASSWORD` set privately. The script refuses mismatched certificates. Never commit the keystore, password, or recovery archive.

Versions 1.6 and earlier were signed with ephemeral debug keys. Without the matching original private key Android does not permit an in-place update. Export a full backup before uninstalling; install the new signed APK and import the backup. Termux and KoboldCPP are independent and should not be uninstalled. The new release key enables normal in-place updates for later versions.

1.7 also reduces long-story index work, avoids rereading cached memory, preserves the latest scene in CYOA requests, restores writing-budget guidance, and handles unfinished sentences without discarding RPG state markers.

Alternatively, on a machine with Android SDK and Gradle 8.9, run `bash scripts/vendor-web.sh`, then `gradle :app:assembleDebug` and install the generated debug APK. Core Tailwind, JSZip, Marked and Pako libraries are downloaded at build time and bundled; optional remote fonts/assets require the internet.

## Android-local KoboldCPP — no API account or inference cost

Install Termux from its F-Droid listing: https://f-droid.org/en/packages/com.termux/

The included `termux/install-kobold.sh` follows the upstream Android build instructions. Save the script as `kobold-install-profiles.sh` in your phone Downloads. In Termux, run:

```bash
termux-setup-storage
bash ~/storage/downloads/kobold-install-profiles.sh
```

Approve Termux's storage prompt, review the script, and confirm the install. Android 3.3 reuses a working KoboldCPP installation or builds it if missing. Choose Fast (Qwen2.5 3B Instruct, 2.1 GB), Balanced (Qwen3 4B Instruct 2507, 2.5 GB), or Storytelling (Stheno 8B v3.2, 4.92 GB, noncommercial license). The script downloads only your selected Q4_K_M GGUF and verifies its pinned SHA-256 checksum. Use Wi-Fi, allow sufficient storage (at least 7 GB free for Stheno), and keep Termux open. Stop the old server with Ctrl+C before upgrading. Existing model files and saved stories are not deleted. No payment or cloud account is used. It creates a restart launcher:

```bash
bash ~/start-ellipsislm-kobold.sh
```

After the local server reports it is running, choose **Local KoboldCPP** in EllipsisLM's Model settings and test the connection. Android 3.3 allows only the three named Q4_K_M server-reported identities; 1B and unknown models are refused. The launcher starts with 4096 context tokens and four CPU threads. It remembers the last selected installed profile. Switch by stopping the running server (Ctrl+C), then using `bash ~/start-ellipsislm-kobold.sh fast`, `balanced`, or `storytelling` (install the chosen profile first). The app cannot start or stop Termux directly. OpenRouter remains separately selectable, free-only. The app translates localhost requests to a native HTTP connection at **127.0.0.1:5001**. The server is loopback-only, redirects are disallowed, and the Android app still prohibits cleartext traffic to other hosts. The native connection streams response chunks to the bundled app. Android may pause or stop Termux during prolonged background operation; reopen Termux and relaunch the server if needed. Press Ctrl+C in Termux to stop the server. Keep context size small initially. Larger models may run poorly or fail on low-RAM phones.

Official docs: https://github.com/LostRuins/koboldcpp#compiling-on-android-termux-installation

## Free cloud alternative

OpenRouter requires a user-owned API key. The app opens the official key page in your regular browser: https://openrouter.ai/keys. Create a key without adding credits, paste it into the app and verify it. Use `openrouter/free` for free text and vision or the permitted free GPT-OSS variants. The free list and availability can change; quota exhaustion fails instead of moving onto billable models. No shared or embedded API token.

You may enable Vision Bridge with OpenRouter's Free Models Router for text-only local models, but that sends image contents to the provider. Keep it disabled for local-only play.

## Implementation and limitations

- The original roleplay/story architect, character/library/scenario editor, lore, map, narrative agents and story import/export engine are bundled, not a remote site.
- KoboldCPP: intended on-phone CPU inference via Termux, not included as a native executable within the APK. Actual installation/build and model performance depend on the phone.
- Images: Pollinations Classic SANA, 45-second per-IP limit, up to 768×768, wordmark, text-to-image only. Internet required, no account, no paid fallback. The free service was previously tested in the web preview; native APK network calls have not been tested.
- Voice: Android offline TTS voice, not customized Gemini speech; select/download an offline voice in your phone's system settings if missing.
- Music: original locally generated ambient pads, not equivalent to Lyria AI music generation. Paid music providers are disabled.
- Vision: free OpenRouter router online. The three supported local model profiles are text-only in this app. Local image creation, reference-image editing, ComfyUI, LM Studio, automated native GPU installs, and Electron-only functions are not provided as working Android features.
- Files: Android's system picker is used. Single export size limit is 128 MB; imported material is subject to device memory. Full backup omits configured API secret fields. Export a backup before uninstalling.
- No payment details or secrets are packaged. Provider quotas are subject to change. Remote asset discovery and cloud generation require internet; local inference and basic bundled UI do not after the provider and assets are installed. Accessing external images or using cloud AI may transmit story information to those services.
- Upstream source code is Apache-2.0 licensed. See LICENSE and NOTICE. Two embedded third-party Firebase key literals were removed before public publication; related third-party discovery integrations may not work.

## Android 1.1: mobile reading and discovery

- Discover stories opens four original offline story packs, with no login or downloads. Public Chub and Wyvern search uses a limited, read-only native HTTPS bridge. Online provider availability may vary.
- **Quick import & read** saves available characters, descriptions, prompts, scenario lore, greetings and lorebook entries, then starts the imported narrative. Quick import skips optional portraits to prioritize speed. Save keeps the story in the library without starting it.
- **Settings → KoboldCPP → Phone performance**: Fast (256 output tokens), Balanced (512), or Full (existing model settings and agents). Fast and Balanced use a compact prompt, select speakers locally, show streamed text and skip automatic secondary AI requests; story data is not deleted. Full restores the desktop-style engine. Actual speed and response quality depend on the phone and GGUF model.
- Existing working Termux/KoboldCPP installation and model do not need reinstalling. Back up your stories and settings before replacing a debug APK; Android requires identical signing keys for an in-place update.

## Android 1.2: Discover fictional worlds

Open Discover worlds from the mobile menu or existing Discover stories. Pick a setting (Naruto, Harry Potter, Azur Lane, One Piece, Genshin Impact, The Elder Scrolls, Middle-earth, Star Wars, Pokémon, The Witcher) or use a custom Wikipedia search. Enter your original character and optionally a timeline, premise or public lore topics. Research & start retrieves small, attributed public reference summaries via MediaWiki, with selected official publisher pages as available, fills character instructions and story lore, then opens a new original adventure. It optionally asks local KoboldCPP for one original opening scene; if unavailable it uses an original built-in opener. There are no API fees or accounts for reference lookup. Existing story hubs remain.

Official pages and community wikis may block requests or change their APIs. The app shows unavailable sources rather than pretending to have retrieved them. It stores source links, dates and short reference excerpts, not copies of books, episodes or game scripts. World lore sources in the menu lists references and allows optional additional topic lookup. Recognized public canon names can be looked up in the background at most once per 90 seconds; no character descriptions or conversations are sent to the reference websites. Turn this off during setup to keep reading entirely offline after initial research. Source lookups and local generation are separate: only KoboldCPP is used for automatic AI openings.

## Android 1.3: complete story turns and CYOA

Fast and Balanced now use response-length-aware token budgets; the default story ceiling is 768 tokens in the KoboldCPP phone settings. Fast long replies can use up to 512 tokens, while Balanced long replies can use up to 768, subject to model context. Existing fast memory and agent optimizations remain. The local story pipeline notices unfinished sentence endings and attempts one short completion request (112 tokens); if that fails, it keeps the last complete sentence where possible. The original saved message is not overwritten unless a manual Finish last sentence repair successfully extends it. Automatic finishing is switchable in settings.

Response Options (CYOA) now works in Fast, Balanced and Full when enabled for the narrative. Immediate starter actions remain available if the model fails or is offline; a bounded background generation supplies scene-specific choices. Selecting a choice cancels stale suggestion work, and Write my own opens a custom action editor that sends the exact entered text through the standard player message path. The choice panel uses a compact, scrollable mobile layout. No new services or fees are required.

## Android 1.4 agent compatibility

Fast and Balanced profiles keep compact prompts without disabling explicitly enabled agents. Local inference requests are serialized with foreground story and private-text requests first, CYOA next, and background updates last. Analysis, stats, and inventory are independently enabled. Journal and example dialogue are included in compact prompts. Director Mode remains experimental and requires multiple model calls per turn; enable it only if the extra latency is acceptable. Tests use mocked local model responses; physical phone testing is required. Back up stories/settings before replacing a debug-signed APK.

## Android 1.5 generation compatibility

All story length/style settings are applied across Fast, Balanced, and Full profiles, including Director scenes. Event Master participates in Director turns and keeps its instruction until a scene succeeds. Visual Master runs after the scene as a background task and honors the chance and image settings. User-edited CYOA, Director, scratchpad, objectivity, event and visual templates feed their respective calls. The automated test suite exercises 11,520 length/style/profile/agent combinations and additional mocked Director, Event and Visual flows; it does not benchmark or test a physical phone.

### Android 1.8 — long World Discovery setup

All five setup fields accept 1,000 words each, including multiline text. Live counters flag over-limit text without deleting it. All input is saved in story metadata and retrievable setup lore. The first three short public topics are searched initially; additional recognized public terms can be looked up during reading. Local opening generation uses balanced excerpts to stay within the configured context window.

The shared Expand editor action is available on narrative authoring text fields across the UI (character profiles, lore, prompts, scenarios, example dialogue, notes, and custom actions). Existing unrestricted editors remain unrestricted. The custom CYOA action no longer has the old 4,000-character cap.

### Android 1.9 — story progression and large histories

The narrator now resolves the selected action from the last scene ending, detects copied openings and first-person narrator takeover, and retries once before saving a response. CYOA options are direct action text only. Long narratives retain their entire canonical chat in IndexedDB and render 80-message pages with earlier/newer navigation. An incrementally maintained compact lexical index retrieves relevant distant events on demand; the local model still receives only context-sized excerpts.

### Android 2.0 — Story toolbox and competitor-inspired improvements

Open **Story toolbox** above the chat composer. Search the complete public narrative with paginated results and jump directly to an earlier message, see its word count, save up to 1,000 words of pinned plot facts, retry the latest AI scene with your own one-time instructions, create a named alternate playthrough from the current save, and export the complete public story as text. Pinned facts are abbreviated in the AI context when space is limited. Alternate playthroughs retain narrative state and share story-level world settings/assets. These local utilities use no paid service or second model.

Fixed the retry animation so temporary “thinking” text never overwrites the saved response, and Director retries receive history from before the scene they are replacing. See [competitive research and implementation notes](docs/COMPETITIVE-RESEARCH.md) for reference products, licensing, limitations and the test strategy.

### Android 2.1 — Graphite interface

Graphite is an original dark theme inspired by desktop game-library interfaces and mobile fiction readers: near-black reading canvas, charcoal surfaces, muted steel-blue actions, compact rectangular buttons, custom line icons, and device-local typography. The portrait header keeps the editable story title, library, world discovery and menu visible. Journal, Stats and Story tools now occupy a dedicated reader strip below the scroll area instead of covering story content. The mobile composer includes a full-width text area and one touch-friendly control row; CYOA still collapses the input until needed. Standard reading mode uses flat prose and a subtle player-action panel; image modes and private threads retain their mode-specific layouts. Device Sans and Book Serif work without downloading fonts. All existing stored stories, model settings, agents and reader controls remain supported. No new service, external artwork or dependency is required.

The theme is applied after all functional patches by `scripts/graphite-theme.py`, which also generates the neutral/steel utility stylesheet. The automated test validates contrast of the key palette pairings, unique DOM anchors, original action wiring, CSS rules, and inline JavaScript syntax. Physical Android visual and inference testing is still needed.

### Android 2.2 — Diagnostics & Testing

Open **Menu → Diagnostics & Testing** or **Settings → Model → Diagnostics & Testing**. This optional, offline diagnostics panel does not change your saved story, selected model, agent settings, or live story history.

- **Quick tests**: verify UI anchors, a committed temporary IndexedDB write/read, all 256 agent-toggle combinations and 3,840 length/style combinations, current-profile output budgets, story ending/encoding checks, CYOA cleanup, progression safeguards, a 30,000+ word synthetic history, and the local KoboldCPP model endpoint.
- **Run all tests**: additionally builds and queries an isolated 1,000,000+ word, 5,000-message synthetic history and performs two bounded synthetic generation requests (128 and 96 output tokens) to KoboldCPP at `127.0.0.1:5001`. Metrics include total latency, streaming first-output time, output size, completion reason, and tokens/sec when the server supplies token usage (or a labeled estimate if output retokenization is available). Actual CYOA output is parsed and counted. No cloud requests or paid providers are used. Stop cancels local requests; the test does not interrupt an already busy story scheduler. Background work queued during the live benchmark resumes after the test.
- **Export report / Copy report**: export JSON using Android's system file picker or copy it to the clipboard. The report includes the device capability estimates, supported model settings (not model filenames), results, manually marked physical-phone checks, and up to 80 recent local request timings and 80 WebView error categories with allowlisted app script names and line numbers when available. No story names, character data, private conversations, credentials, actual prompts, model output, request URLs, or raw stack traces are collected or uploaded. The small last report is stored locally, including partial results if interrupted; runtime monitoring is limited to the ongoing WebView session.
- The large-history test operates in isolated in-memory structures; the storage smoke test uses a separate small temporary database, not the live story database. It does not write a million words to disk. Agent tests verify logic and bounds, not actual inference for every combination. The benchmark is not a full long-context playthrough. Device information is browser-reported, so RAM estimates may be absent, and the panel cannot measure CPU temperature, battery drain, total process RAM, Android native crashes or system logs. Physical-device checks remain manual.

Start your existing Termux KoboldCPP launcher, wait for the model to load, install the signed update over 2.1, then run all tests and send the exported JSON report for debugging. The original Graphite interface and all older stories and settings remain intact.

### Android 2.3 — Measured choice-path optimization

The default local KoboldCPP CYOA prompt now includes the latest scene ending only once, one short set of action instructions, up to three recent **public** player actions, and bounded pinned plot facts. The prompt is capped at 2,300 characters or a smaller context-dependent ceiling; recent actions are selected by scanning backwards until three are found, rather than filtering/copying the entire history. The custom CYOA template and non-local provider paths retain their existing handling; response option count, output token limit, fallback actions, and Write my own remain unchanged.

Diagnostics adds a context-configuration check. The entered KoboldCPP context and the app-side story-prompt context ceiling (currently 16,384 tokens maximum) are separate; an entered value above the app ceiling is reported as a warning. The actual running server context is not queried or changed. Set the app value to match the server launch setting.

The local scheduler now records numeric queue time, execution time, total request time, prompt/output character counts and requested output budget, where available. Execution time includes the API request, model prefill/generation, streaming and processing, not just model inference. This permits analysis of whether delayed choices waited behind agents or took longer to generate. The export also categorizes resource failures (allowlisted tag, link relationship and local/remote category), without storing resource URLs. Reports remain local unless the user exports them; no raw user report, personal device model, prompt, story content or model response is posted to GitHub. All prior diagnoses and the original signed-update path remain supported. These optimizations are verified with synthetic prompt comparisons and mocked transport; physical latency improvement requires another on-device report.

### Android 2.4 — Action-first narration, foreground priority and automated device tests

- The local story prompt prioritizes the current action and the latest resolved scene; it asks for an immediate observable result or specific obstacle, persistent conditions, and new consequences without restarting the story. It bounds routine prompt size to 10,500 characters (long author instructions can retain more within the token budget) and excludes private chat. A short action in Novel mode uses at most 1,024 output tokens, and a short action in other modes at most 768; longer authored instructions retain their configured limit. Drafts that repeat prior prose, take over player actions, or fail explicit shutdown/reset checks get one shorter retry before being rejected. Saved history is not rewritten. A tiny unfinished tail after ample complete prose may be trimmed without a second inference call.
- Foreground story work and choices take priority over optional agents. An active optional request is aborted and requeued when the reader acts; it resumes when the queue is idle. Periodic local knowledge work starts only after committed AI scenes and is coalesced; auxiliary context excerpts are shorter and local automatic lore condensation is disabled to preserve stored lore. Cancellation depends on the local backend honoring client disconnect.
- Diagnose the effective local context with the optional KoboldCPP context endpoint; if it is unsupported/unreachable, use the configured context with the existing app ceiling and report that it was not verified. The app does not change the Termux model configuration.
- Run all tests replaces the manual checklist with automatic isolated WebView UI checks, saved-narrative read, local asset fetch, queue preemption/reservation, all toggle/length/style combinations, synthetic million-word history, live connection, speed, choices, three sequential action-resolution turns, grouped agent output-format tests and longer-context retrieval. Pending foreground work finishes before the live suite; optional requests wait and then resume. Every requested row receives an explicit pass, warning, failure or cancellation, including dependency failures and timeouts. Export contains only allowlisted categories, numerical metrics and test outcomes. Native keyboard, actual device rotation/resume, airplane-mode switches, battery/temperature and Android system logs cannot be measured by these WebView tests.
- This release maintains the app ID, signing certificate and saved-story schema. Existing stories are preserved. Live output quality and actual phone latency must be verified with the on-device report; synthetic tests alone do not guarantee fluent story progression.

### Android 2.5 — Recover custom actions and improve live diagnostics

- A small local action uses a tighter scene-first prompt (routine maximum 5,200 characters), and the one automatic recovery call uses the latest scene, limited pinned facts and exact pending action, with at most 224 output tokens. Natural consequences and opening a map to inspect it are not treated as an unauthorized player decision. An intact, validated action-result prefix may be retained. If the model still fails validation, the reader gets an editable review panel with **Retry action** and **Use this draft**; no rejected text is automatically committed. The player's action remains saved and is not submitted again. This is a deliberate author approval path, not a bypass of automatic validation.
- Local narrator stories select the narrator directly when available; other local automatic speaker selection gets a smaller recent public history and a 96-token cap. Pending persona tasks no longer block a local story request.
- Diagnostics now distinguishes context configured in the app, the detected server context (allocated or reported), and the effective ceiling. It tries two read-only loopback endpoints; if the WebView cannot reach them or the server does not report a valid capacity, story prompts use a conservative maximum of 4,096 context tokens instead of silently assuming the configured value. No Termux setting is changed.
- Fixed the duplicated diagnostics settings ID and rewrote simulated viewport testing to measure separate frames. Choice interaction checks now include editable recovery, accepting and retrying an isolated draft. Full tests cover 23 checks; live progression retries once with production recovery prompts and exports per-attempt failure categories; synthetic agent tests report missing fields and retry. Long-context reports distinguish total throughput from estimated output-generation rate. Image tests decode a bundled fixture and report actual free image-provider request telemetry when available (separate from prompt generation). Diagnostics does not make an external image request or alter existing stories.
- Tested the packaged JS and actual HTTP/SSE parser with mocked model outputs, including repeated replies, recovery, repeated failure, author approval, queue handling and million-word archive retrieval. Physical Android, live model quality, image-provider availability, native keyboard and device lifecycle still require on-device verification. This release retains the Android application identity and signing certificate.

### Android 2.6 — Native fullscreen reading and efficiency

- Tap the reading area once to hide Android system bars; tap again to restore them. The header fullscreen button does the same. Scrolling, selection, long presses and interactive controls do not toggle the mode. Android Back exits fullscreen first. Safe system-bar, display-cutout and keyboard insets are applied to the native WebView container, keeping app buttons clear of the status bar; transient system bars remain available via Android edge gestures. Response versions now have their own button.
- The native loopback bridge permits read-only KoboldCPP context probes through the same restricted localhost transport as inference. It handles rejected streaming requests and cancellation cleanly. The app does not change model or server configuration.
- Long-history retrieval preserves exact scoring and recency order while keeping only the best eight results; periodic agents and speaker selection read only their required recent public messages. Identical confirmed native-memory snapshots avoid redundant disk writes.
- Full diagnostics now include native fullscreen/status-bar layout round trips, restore the original mode, and report actual native measurements separately from WebView fixtures. The regression suite checks tap interactions and archive ranking. Physical phone latency, model quality, keyboard and lifecycle still require on-device verification.

### Android 2.7 — Action resolution and interrupted-stream recovery

- A short local narrator turn prioritizes the newest reader action over an older objective. Explicit retreat/escape/withdrawal synonyms (including informal “run away”) are validated for actual movement away or a specific obstruction. A requested readiness change must also be resolved. Repeating an earlier investigation instead is rejected; earlier resolved questions are not new instructions. Quick retreat requests have a smaller prompt and output ceiling; long authored instructions keep their configured budget. An accepted story remains the only source of new canonical events.
- One compact recovery attempt is allowed. A stream interruption can preserve an intact, action-resolving prefix, or retry the exact pending action once; if the next draft is still unresolved, the editable review remains available. User cancellation is never retried. The recovery path never submits another user message or invents a fallback outcome. Choices use the newest goal, and background analysis excerpts are smaller.
- Full diagnostics now use actual normal production prompts for four live progression turns (including a deliberate change from investigation to escape), then the same recovery prompt on a failed attempt. Accepted/rejected/recovered/transport categories are exported without story text. The regression uses actual mocked HTTP/SSE streaming, conflicting actions, failure/review, partial response recovery, and user cancellation.
- The effective server context is still auto-bounded without changing the configured launcher. Larger model contexts or different models require separate device testing. These are targeted action-resolution heuristics, not a guarantee of perfect prose or arbitrary semantic understanding.

## 2.8 — action fidelity, map grounding and reading endurance

The latest explicit player action outranks earlier choice suggestions and optional plot twists. The narrator is instructed to resolve the action first, preserve identity, advance one causal event and avoid repeating the opening; recovery prompts remove superseded proposals. Map generation receives the active premise and recent scene, rejects placeholder labels and invalid coordinates, and cannot inject a location into story context until corroborated by public story text or lore. Local map expansion starts with one tile. Obsolete scene-specific background jobs are discarded or coalesced, and empty stories offer restart or fresh-opening controls. Context input must be a token count of at least 1,024; match it to the detected allocated server context (4,096 in the supplied device logs).

Diagnostics now audits all 23 editable default prompt contracts and placeholder substitution, tests map grounding and a live maritime map, and runs an original short serial sample using production narrative prompts and validation. **Run all + 100-hour story (resume)** additionally attempts 1,200,000 accepted narrative words (100 reading hours at an assumed 200 words/minute), with varied generated choices, periodic model rubric scores and an isolated IndexedDB checkpoint. Stop/resume is supported; failed turns do not count as words. The long test needs real local inference, may take many hours or fail before reaching its target, and is not a guarantee of literary quality. It does not use or alter the reader's saved stories. Physical keyboard, rotation, lifecycle, network and all possible user interactions still require device verification.

## 2.9 — high-throughput endurance and targeted live-check repairs

The 2.8 phone report measured 2,029 accepted words in 255.7 seconds (7.9 words/sec), with another several minutes spent on repeated full diagnostics. **Fast 100-hour story (resume)** now runs only local model reservation, connection/context checks and the endurance workload. It reuses the existing 2.8 isolated IndexedDB checkpoint and allows up to 2,048 output tokens per block at a verified 4,096-token server context, instead of 768. A short story tail, continuity summary and the chosen action replace the larger per-turn diagnostic prompt. Each completion can include two next actions; options are removed before counting narrative words. Separate choice inference is used only when inline actions are missing. Every four accepted blocks (and at the target) a compact rubric checks action outcome, change, continuity and pacing; missing rubric fields are reported separately from genuine negative scores. Accepted blocks are committed before reviewing them, and pending reviews resume after interruption. The report includes observed accepted words/sec, estimated remaining hours, request counts and prompt characters. These are measurements, not guaranteed model acceleration. The normal full diagnostics still uses the production story engine.

Local single-cell map generation now requests name, description and visual lines and assigns the selected grid coordinates mechanically; explicit mismatches and invalid names remain rejected. The live map test retries formatting once. Explicit retreat prompts now focus on the last resolved scene and the current departure, and recognize concrete exit movement without accepting hypothetical intent. The actual live model must still demonstrate that these changes resolve the previously failing checks.

## 3.0 Android: causal continuity and free-provider comparison

- More concise local narrator and choice prompts; the latest player action is retained verbatim at the end. Completed public choice/result pairs are recovered from the canonical saved transcript, independent of optional agent latency. Recent explicitly confirmed shutdowns are checked for direct contradictions; explained state changes remain possible. Existing custom prompts and archives are retained.
- Diagnostics offers isolated 1,000-, 10,000-, 100,000- and 1,200,000-word endurance checkpoints. When inline choices are absent, endurance uses clearly counted scripted actions instead of an extra inference request. Rejected turns and evaluator calls are counted separately. The original 100-hour checkpoint remains compatible; shorter tests use different databases.
- Diagnostics > Compare local and free cloud AI: paste your own OpenRouter key, explicitly request the zero-price catalog, choose an exact free model, then run. Zero prompt/completion pricing and any catalog request surcharge are checked. Cloud requests are capped at zero price; no paid or alternate model fallback. Both models receive the same fictional initial premise, action sequence, sampling settings, and output budget. Each model advances its own story. Failed turns are marked, with fixture reset for subsequent checks; accepted words, time, attempts, and per-turn validation are exported. No saved story text or API keys are sent to the comparison, and no secret or local model filename is exported. Cloud model ID is public. Regular diagnostics remain offline except for loopback.
- The comparison is not a literary-quality certification; full local story arc and endurance still check heuristic quality, and real device/model performance must be measured independently.

## 3.1 Android: state authority, lighter agents and progression regressions

The 3.0 real-story transcript exposed a problem that the isolated passage tests
did not cover: automatic location analysis could call the movement controller,
which then generated another response, even without the reader choosing travel.
3.1 makes the map-confirmation event authoritative and removes that automatic
movement side effect. Existing saved system events remain readable. The next
arrival prompt is anchored to the confirmed destination, not the old scene;
high-confidence contradictory location assertions are rejected. Text-only
travel can remain narrative-only until the reader confirms the map location.
No existing saved story, prompt customization, or map tile is rewritten.

The local Director now makes one normal validated story request with a causal
beat cue; explicit NPC selection, regeneration, event chance and attachments
remain supported. Any uses an active narrator for physical/world actions and
routes explicit named dialogue to the addressed NPC where possible. Player
agency checks now apply to NPCs as well as narrators. Choice generation asks
for different intents and filters redundant observation variants. Shorter local
persona and turn-analysis inputs reduce prefill while retaining extraction
contracts and privacy. The original memory index still retrieves distant facts.
The diagnostics now exercise confirmed movement, NPC player takeover, choice
diversity and concrete opening outcomes, and report full-arc rejection reasons.

Free comparison checks the live zero-priced catalogue, keeps the exact selected
model and zero-price caps, permits backup providers for that same free model,
and stops on 404/429/authorization/availability failures instead of scoring
unavailable requests as bad prose. Local results are reused for up to 15
minutes in the same session, with an explicit fresh-run checkbox. No API key
or private story is included in diagnostic reports. Free quota and capacity are
outside app control. The local CPU remains the throughput ceiling for a genuine
1.2-million-word generated endurance run.

Research informing the design:
- Anthropic, Building effective agents: https://www.anthropic.com/research/building-effective-agents
- Anthropic, Effective context engineering for AI agents: https://www.anthropic.com/research/effective-context-engineering-for-ai-agents
- Park et al., Generative Agents: https://arxiv.org/abs/2304.03442
- inklewriter interactive branching: https://www.inklestudios.com/inklewriter/getting-started/
- OpenRouter provider selection and limits: https://openrouter.ai/docs/guides/routing/provider-selection and https://openrouter.ai/docs/api_reference/limits

Regression tests use synthetic originals and mocked inference. Physical Android
and live local/cloud literary quality require the on-device tests.

## Android 3.2: 3B-only local model and story recovery

- The previous 1B local setup is no longer accepted. Use the bundled setup script to migrate without reinstalling Termux or deleting stories. The model weights are downloaded separately from the APK. The application validates the single advertised model identity for each local inference request; checksum verification is performed by the installer, not by the HTTP service.
- The local story path no longer imposes character-name stops or trims a complete generated turn to an arbitrary length. A retry retains the selected output budget and scene context; very short, unresolved or incomplete drafts are sent to editable review rather than silently replacing valid prose. A completed prefix must retain most of the draft and pass validation.
- These are application-level safeguards, not proof that the model will produce high-quality prose. Actual phone speed, model adherence, and sustained thermal behavior require on-device testing.

## Android 3.3: three selectable local models

- Settings → Local KoboldCPP has a model profile command picker and verified running-model check. These model names are separate from the phone performance profiles. All three are local, free inference; the former 1B and unrecognized models are blocked. Stheno's CC-BY-NC-4.0 license permits noncommercial use.
- The setup script accepts an optional `fast`, `balanced` or `storytelling` argument, or prompts when no argument is supplied. Download each model separately; SHA-256 is checked during installation. A successful old 3.2 download can be reused after verification. No existing model or story is deleted. The app checks server-advertised model identity, not weight contents.
- Diagnostics → Compare local models → Test running local model runs two fixed synthetic four-turn scenarios with temperature 0.15, 4096 verified server context and a 192-token story budget per attempt. It records action compliance, fixture resets, first-attempt success, retries, salvage, rejection categories, accepted words and timed generation. The second fixture checks direct answers, fixed facts and arrival. Each model sees its own generated history, and any reset is explicitly reported. A self-review is advisory only; read the locally saved synthetic excerpts to compare actual prose. The latest completed result for each profile persists across restarts; reports export aggregate metrics only. A model change or wrong context does not overwrite previous results.
- On-device generation and sustained performance have not been verified by the automated build. An older KoboldCPP build may need updating for Qwen3. The 8B model has higher RAM requirements and may be slower.

## 3.4 Android — context and continuity update

The same verified GGUF files and existing saved stories are retained. The installer and launcher accept a second argument: 4096, 8192, 16384, or 32768. Stheno is conservatively limited to 8192 in this launcher. Initial migration defaults to 4096; each profile retains its last successfully requested allocation. Example:
```sh
bash ~/storage/downloads/kobold-install-profiles.sh balanced 8192
# Stop the server using Ctrl+C before changing allocation:
bash ~/start-ellipsislm-kobold.sh balanced 16384
```
In Model Settings, **Check running model**, then **Use detected context** to match app settings. The app clips to verified allocated capacity (unverified/report-only capacity falls back to 4096); 32768 is an experimental maximum, not a guarantee of phone RAM or speed. The app's production prompt expands relevant history, original premise and author pins when context permits; unused context is not filled for small scenes. Older explicit shutdown state is derived from completed public turns. Tokenizer measurements and section sizes appear in diagnostic session metrics; no actual story text is exported.

Run **Compare local models / Test running local model** after each restart; records are keyed by both model and allocated context, with a stricter v2 fixture suite and a tokenizer-measured three-fact recall probe at roughly 68% occupancy. Old 3.3 comparison records remain separately stored and cannot be compared directly. Start with Qwen3 at 4096 and 8192, then 16384 if the phone handles it. The fixture checks detect specific contradictions and player actions, not general semantic truth; self-review is advisory. No paid fallback, no story uploads. The full diagnostics suite now also exercises measured long-context recall. The large probes can take minutes. Stop and reduce context if device memory/performance becomes inadequate.

Source references: Qwen3-4B-Instruct-2507 official model card (https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507), Qwen2.5-3B-Instruct official card (https://huggingface.co/Qwen/Qwen2.5-3B-Instruct), KoboldCPP context-size documentation (https://github.com/LostRuins/koboldcpp.net/blob/main/src/content/docs/docs/settings/context-size.mdoc). This release does not add unsupported cache flags or claim measured physical-phone speedups.
