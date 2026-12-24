# EllipsisLM Android — competitive research and 2.0 implementation
Updated 2026-12-24.

## Reference projects
| Project | Relevant capability | Source / terms |
|---|---|---|
| SillyTavern | Keyword-triggered world info, selective context, export/migration, checkpoint branches | [Repository, AGPL-3.0](https://github.com/SillyTavern/SillyTavern); [World Info](https://docs.sillytavern.app/usage/core-concepts/worldinfo/); [Chat file management](https://docs.sillytavern.app/usage/core-concepts/chatfilemanagement/) |
| RisuAI | Lorebooks, roleplaying groups, model output processing | [Repository, GPL-3.0](https://github.com/kwaroran/RisuAI) |
| KoboldAI Lite | Small dependency-free interface, story-mode save/load, author's notes, context accounting | [Repository](https://github.com/LostRuins/lite.koboldai.net); [AGPLv3 notice](https://github.com/henk717/koboldai.com/blob/main/docs/Koboldai.net.md) |
| Agnaistic | Keyword-triggered, prioritized memory and optional retrieval | [Repository and memory description](https://github.com/GenFun-AI/agnai/blob/main/instructions/memory.md) |
| TinyTavern | Mobile-first interactive books and character conversations | [Repository, MIT](https://github.com/virkillz/tinytavern) |
| AI Dungeon | Plot Essentials and user-directed retry | [Official first-turn guide](https://aidungeon.com/articles/ai-dungeon); [Guided retry patch](https://play.aidungeon.com/whats-new/patch/patch%3A100000148) |
| Infinite Worlds | User actions, authored worlds, multiple save slots | [Official site](https://infiniteworlds.app/); [Main menu wiki](https://infiniteworlds.mywikis.wiki/wiki/Main_menu) |

## What was implemented
These implementations are original EllipsisLM Android code inspired by publicly described capabilities. No third-party competitor source, artwork, proprietary prompt or interface was incorporated. Existing upstream EllipsisLM licensing and attributions are unchanged. Any future direct reuse must verify the exact file's license and satisfy its attribution, redistribution and source obligations before incorporation.

- An offline Story toolbox opens from the chat composer. Search all public messages, display at most 40 results at a time, and jump to the corresponding 80-message reader page. Search cooperatively yields while scanning and supports cancellation. It excludes hidden, exclusive-character and private messages.
- Pinned plot facts are saved per narrative, up to 1,000 words, and supplied as bounded excerpts to normal and Director-generated narrative prompts and CYOA. The full authored text stays in the save. Small contexts may only include selected excerpts.
- One-time guided retry of the latest completed AI scene uses ordinary response versioning, not a second story or a synthetic player message. Corrected the error path and old content preservation. Director final generation uses the history before the response being replaced.
- Save a named copy of the current narrative; the original is untouched. Checkpoint copies include the actual saved transcript and narrative state at the current turn. Copies share story-level world settings and assets (as existing EllipsisLM narrative duplication does); they are not complete independent world backups.
- Plain-text export includes the entire public transcript rather than the visible page.
- Existing Character Card v2 / lorebook import, original World Discovery, local provider selection, persistent distant-event retrieval and CYOA are retained rather than duplicated. No new server, embedding model, paid service or dependency.

## Test strategy
Run the existing generation, memory, reader-flow, authoring, world discovery and transport suites, plus tests/reader-desk.test.cjs for million-word search, privacy, pagination, pin persistence and bounded prompts, single-use revision advice, checkpoint isolation and failures. The tests simulate saved history and model/server replies; they do not imply a million live AI-generated words or a physical Android benchmark.

## Future candidates
Prioritize cheap local deterministic processing before installing additional models: relevance-weighted per-entry lore controls, interoperable chat-file migration, incremental per-message storage, and optional offline summaries. Preserve data first; semantic retrieval and more automated agents can be opt-in only after measuring memory and latency on representative Android hardware.
