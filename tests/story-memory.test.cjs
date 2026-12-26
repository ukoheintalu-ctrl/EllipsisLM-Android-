const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const html=fs.readFileSync(process.argv[2]||'work/assets/index.html','utf8');
const path=require('path'),dir=path.dirname(process.argv[2]||'work/assets/index.html');
const ctx={console,Map,Set,Date,JSON,Math,Promise,setTimeout,clearTimeout,AbortController,DOMException};
ctx.window=ctx;
ctx.GenerationOptions={lengthRule:s=>s.responseLength||'normal',styleRule:s=>s.responseStyle||'normal'};
ctx.MobileAgents={examples:()=>'',journalContext:s=>s.journal||''};
vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(dir,'story-memory.js'),'utf8')+'\nthis.M=StoryMemory',ctx);
const M=ctx.M,player={id:'player',is_user:true,name:'Player'},actor={id:'npc',name:'Narrator',is_narrator:true,description:'Narrator persona'};
const old='The sand beneath your boots crunched with a deliberate rhythm. The blue formations pulsed with a faint energy signature. The scanner detected a temporal disturbance. The vessel remained dormant. '.repeat(30);
const h=[{type:'chat',character_id:'npc',content:old},{type:'chat',character_id:'player',content:'Scan the exterior.'},{type:'chat',character_id:'npc',content:old+'A small aperture was identified.'},{type:'chat',character_id:'player',content:'Scan the violet crystal.'},{type:'chat',character_id:'npc',content:old+'The crystal emits a stable heat signature.'},{type:'chat',character_id:'player',content:'Emit one low-power pulse now.'}];
const state={apiProvider:'koboldcpp',koboldcpp_context_size:4096,id:'story-A',narrativeId:'A',characters:[player,actor],chat_history:h,static_entries:[{title:'Vessel lore',content:'Old records show a crystalline research platform. '.repeat(1000)}],dynamic_entries:[{title:'Pulse reaction',triggers:'pulse',content:'The vessel responds to pulses.'}],narrative_timeline:['Earlier encounter.'],journal:'Objective: investigate.'};
const components={charToAct:actor,system_prompt:'Continue the adventure.',characters:'Player and narrator.',location_context:'Baltic coastal rocks',stats_context:'Stable.',event_master_prompt:'A door opens.',customInstruction:'Introduce a signal.'};
let runs=0;
for(const provider of ['koboldcpp','openrouter'])for(const context of [1024,2048,4096,8192,16384])for(const length of ['normal','short','medium','long','novel'])for(const style of ['normal','prose','roleplay'])for(const agents of [false,true]){
    const s={...state,apiProvider:provider,koboldcpp_context_size:context,responseLength:length,responseStyle:style},c={...components,event_master_prompt:agents?'A door opens.':'',customInstruction:agents?'Introduce a signal.':''};
    const out=M.render(M.meta(c,s,h),Math.min(512,Math.floor(context*.25)));
    assert(out.text.endsWith('Narrator:'));assert(out.text.includes('Emit one low-power pulse now.'));
    assert(out.text.indexOf('LATEST PLAYER ACTION')>out.text.indexOf('LAST RESOLVED SCENE'));
    assert(out.text.length<=M.budget(s,Math.min(512,Math.floor(context*.25))));
    assert(!out.text.includes(old));assert.equal(h.length,6);runs++;
}
const longHistory=Array.from({length:1200},(_,i)=>({id:'msg-'+i,type:'chat',character_id:i%2?'player':'npc',content:'Turn '+i+' describes a unique discovery.'}));
const firstIndex=M.snapshot('long',longHistory,player,state);
assert.equal(firstIndex.entries.length,480);
let extracted=0,originalExcerpt=M.excerpt;
M.excerpt=function(...args){extracted++;return originalExcerpt.apply(this,args);};
const extended=[...longHistory,{id:'new',type:'chat',character_id:'npc',content:'A new event unfolds.'}];
const newIndex=M.snapshot('long',extended,player,state,firstIndex);
assert.equal(newIndex.messageCount,1201);assert.equal(newIndex.entries.length,480);assert.equal(extracted,1);
const edited=extended.slice();edited[1200]={...edited[1200],content:'An edited event unfolds.'};
const editedIndex=M.snapshot('long',edited,player,state,newIndex);
assert.equal(editedIndex.entries.at(-1).note,'An edited event unfolds.');assert.equal(extracted,2);
M.excerpt=originalExcerpt;
const meta=M.meta(components,state,h);
assert(M.repeated(old,meta));
assert(!M.repeated('The scanner returns a new pattern: three short pulses. A hatch opens, exposing a previously unseen console.',meta));
const snap=M.snapshot('A',h,player,state);
M.cache.set(M.key('story-A','A'),snap);assert.equal(M.record(meta),snap);
const changed=h.slice(0,-2);assert.notEqual(M.record(M.meta(components,state,changed)),snap);
assert(!M.render(M.meta(components,state,changed),512).text.includes('Emit one low-power pulse now.'));
const b=M.meta(components,{...state,narrativeId:'B'},changed);assert.equal(M.record(b).narrativeId,'B');
const privateMsg={type:'chat',character_id:'npc',exclusive_to_char_id:'other',content:'SECRET OTHER PLAYER'};
assert(!M.render(M.meta(components,state,[...h,privateMsg]),512).text.includes(privateMsg.content));
assert(!M.snapshot('A',[...h,privateMsg],player,state).entries.some(x=>x.note.includes(privateMsg.content)));
assert.throws(()=>M.render(M.meta(components,{...state,koboldcpp_context_size:1024},[...h,{type:'chat',character_id:'player',content:'x'.repeat(5000)}]),256),/too long/);
assert(html.includes('StoryMemory.install()'));assert(html.includes('StoryMemory.attach'));assert(html.includes('Export current story memory'));
assert(fs.readFileSync(path.join(dir,'android-free.js'),'utf8').includes('/api/extra/tokencount'));
console.log('PASS: '+runs+' provider/context/length/style/agent configurations; persistence isolation, rollback, private messages, repeated-prose detection, oversized actions and integration anchors.');
// Syntax-check inline engine scripts, ignoring external scripts.
for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)){if(m[1].trim())new vm.Script(m[1]);}
console.log('PASS: all inline JavaScript parses.');
(async()=>{
    const disk=new Map(),folders=new Set();let calls=0,reads=0;
    ctx.EllipsisNative={};
    ctx.AndroidFree={call:async (action,p)=>{
        if(action==='storyMemoryInit'){for(const s of p.stories)folders.add(s.id);return '';}
        if(action==='storyMemoryWrite'){folders.add(p.storyId);disk.set(M.key(p.storyId,p.narrativeId),p.data);return '';}
        if(action==='storyMemoryRead'){reads++;return disk.get(M.key(p.storyId,p.narrativeId))||'';}
        if(action==='storyMemoryDelete'){disk.delete(M.key(p.storyId,p.narrativeId));return '';}
        if(action==='storyMemoryDeleteStory'){folders.delete(p.storyId);for(const [k,v] of disk)if(JSON.parse(v).storyId===p.storyId)disk.delete(k);return '';}
        if(action==='storyMemoryClear'){disk.clear();folders.clear();return '';}
        throw Error('Unknown action');
    }};
    ctx.StateManager={getState:()=>state};
    ctx.DBService={getAllStories:async()=>[],saveStory:async()=>true,deleteStory:async()=>true,saveNarrative:async()=>true,deleteNarrative:async()=>true,clearStore:async()=>true};
    const rf=vm.runInContext(fs.readFileSync(path.join(dir,'reader-flow.js'),'utf8').replace('const ReaderFlow =','var ReaderFlow =')+'\nReaderFlow',ctx);
    ctx.ReaderFlow={...rf,storyBudget:()=>512,guidance:p=>p,completeTurn:async function(prompt,s){
        const sent=this.guidance(prompt,s,512).text;
        assert(sent.includes('Emit one low-power pulse now.'));
        calls++;
        return {text:calls===1?old:'The scanner responds with three short pulses. A concealed hatch opens, exposing an active display. The screen identifies the response as a low-energy handshake and names the nearby research platform. A steady green indicator confirms the link, while an amber indicator marks the unopened access panel. The system waits for a new instruction.'};
    },choicePrompt:()=> 'Four options based on latest scene:'};
    ctx.fetch=async()=>({ok:true,json:async()=>({value:1400})});
    M.install();
    await ctx.DBService.saveNarrative({id:'A',state:{chat_history:h}});
    const key=M.key('story-A','A');assert(disk.has(key));assert.equal(JSON.parse(disk.get(key)).messageCount,h.length);
    M.cache.clear();await M.load({storyId:'story-A',id:'A'});assert.equal(M.cache.get(key).messageCount,h.length);assert.equal(reads,1);await M.load({storyId:'story-A',id:'A'});assert.equal(reads,1);
    const prompt=M.attach({text:'',images:[]},M.meta(components,state,h));
    const reply=await ctx.ReaderFlow.completeTurn(prompt,state,new AbortController().signal,{});
    assert.equal(calls,2);assert(reply.text.includes('hatch opens'));
    assert.equal(JSON.parse(disk.get(key)).messageCount,h.length); // draft attempt is never saved
    await ctx.DBService.deleteNarrative('A');assert(!disk.has(key));
    await ctx.DBService.saveNarrative({id:'A',state:{chat_history:h}});
    await ctx.DBService.clearStore('narratives');assert.equal(disk.size,0);
    // 525 independent stories, including deliberately reused playthrough IDs.
    const all=Array.from({length:525},(_,i)=>({id:'story-'+i,name:'Story '+i,characters:[player,actor],narratives:[{id:'play-'+i}]}));
    await M.initStories(all);
    assert.equal(folders.size,525);
    for(let i=0;i<525;i++){const st=all[i];await ctx.DBService.saveNarrative({id:'play-'+i,story_id:st.id,state:{chat_history:[{type:'chat',character_id:'player',content:'Unique event '+i}]}});}
    assert.equal(disk.size,525);assert(M.cache.size<=16);
    for(const i of [0,99,249,524]){const k=M.key('story-'+i,'play-'+i);await M.load({storyId:'story-'+i,id:'play-'+i});assert.equal(M.cache.get(k).entries[0].note,'Unique event '+i);}
    await ctx.DBService.deleteStory('story-249');assert.equal(folders.size,524);assert.equal(disk.size,524);
    console.log('PASS: 525 independently indexed story folders and memory records; only 16 cached in RAM.');
    console.log('PASS: mocked Android write, reload, delete, reset and one-time repeat retry; draft attempts not stored.');
})().catch(err=>{console.error(err);process.exitCode=1;});
