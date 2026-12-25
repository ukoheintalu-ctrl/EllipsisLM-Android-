const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const htmlPath=process.argv[2]||'packaged/index.html',dir=path.dirname(htmlPath);
const ctx=vm.createContext({console,Map,Set,Date,JSON,Math,Promise,setTimeout,clearTimeout,AbortController,DOMException});
vm.runInContext(fs.readFileSync(path.join(dir,'story-memory.js'),'utf8')+'\nthis.M=StoryMemory',ctx);
const M=ctx.M,player={id:'p',name:'Traveler',is_user:true},narrator={id:'n',name:'Narrator',is_narrator:true,description:'External narrator'};
ctx.GenerationOptions={lengthRule:()=> 'Continue in paragraphs.',styleRule:()=> 'Use plain prose.'};ctx.MobileAgents={examples:()=>'',journalContext:()=>''};
const state={id:'large-story',narrativeId:'narrative-1',apiProvider:'koboldcpp',koboldcpp_context_size:4096,characters:[player,narrator],static_entries:[],dynamic_entries:[],world_discovery:{worldId:'synthetic-world'}};
const comp={charToAct:narrator,system_prompt:'Continue the original adventure.',characters:'Narrator and player.'};
const opening='The lantern flickered across the station entrance, casting narrow shadows on the stone walls.';
const first=opening+' My designation was Traveler. The assistant reported a vibration. You detected a brass device.';
const result=opening+' It was a long storm. '+('A completely different paragraph followed with many new details and repeated descriptions of the silent corridor. '.repeat(20));
const small=[{id:'one',type:'chat',character_id:'n',content:first},{id:'two',type:'chat',character_id:'p',content:'Adjust the lamp.'},{id:'three',type:'chat',character_id:'n',content:'The brass device begins to pulse. A portal opens.'},{id:'four',type:'chat',character_id:'p',content:'Perform a diagnostic sweep.'}];
let meta=M.meta(comp,state,small);
assert(M.repeated(result,meta),'Repeated opening must be detected even when most text is new.');
assert(M.wrongVoice('I initiated a scan. My systems began to fail.',meta));
assert(!M.wrongVoice('Your lamp steadies. Mira says, “I have a reading from my sensors.” A portal opens.',meta));
let prompt=M.render(meta,512).text;
assert(prompt.includes('NOT Traveler')&&prompt.includes('LATEST PLAYER ACTION')&&prompt.includes('Perform a diagnostic sweep.')&&prompt.includes('portal opens'));
assert(prompt.indexOf('Perform a diagnostic sweep.')>prompt.indexOf('LAST RESOLVED SCENE')&&prompt.indexOf('Perform a diagnostic sweep.')===prompt.lastIndexOf('Perform a diagnostic sweep.'));
assert(!M.repeated('The diagnostics reveal an intact drive. A portal opens beyond the station, and a distant patrol calls for contact.',meta));
console.log('PASS: copied opening and player takeover detected; latest player action and current scene prioritized.');
// One million words spread across 4,000 independently timestamped turns, plus user actions.
const filler=Array.from({length:248},(_,i)=>'detail'+i).join(' ');
const history=[];
for(let i=0;i<4000;i++){
 let content='Event '+i+' '+filler;
 if(i===2000)content='The crew recovered the unique ZirconVault relic. Its access code is MoonstoneHarbor. '+filler;
 history.push({id:'turn-'+i,type:'chat',character_id:'n',content});
 if(i%4===0)history.push({id:'player-'+i,type:'chat',character_id:'p',content:'I record the result and continue.'});
}
history.push({id:'last-action',type:'chat',character_id:'p',content:'Use ZirconVault to recover MoonstoneHarbor.'});
const words=history.reduce((n,m)=>n+(m.content.match(/\S+/gu)||[]).length,0);assert(words>=1000000);
state.chat_history=history;
const before=JSON.stringify(history);const start=Date.now();meta=M.meta(comp,state,history);
const archive=M.archiveIndex(meta);assert.equal(archive.keys.length,history.length);
const retrieved=M.searchArchive(meta,M.words('ZirconVault MoonstoneHarbor'),new Set());
assert(retrieved.some(e=>e.note.includes('ZirconVault')&&e.note.includes('MoonstoneHarbor')),'distant unique event not retrieved');
const full=M.render(meta,512);assert(full.text.includes('Use ZirconVault to recover MoonstoneHarbor.'));
assert(full.text.includes('access code is MoonstoneHarbor'));assert(full.text.length<=M.budget(state,512));
assert.equal(JSON.stringify(history),before,'canonical transcript was modified');
let pages=0,visited=0;
ctx.StateManager={getState:()=>state};ctx.UIManager={renderChat(){}};
for(let p=M.page(state);;p=M.page(state)){
 assert(p.end-p.start<=80);visited+=p.end-p.start;pages++;if(p.start===0)break;M.movePage(-1);
}
assert.equal(visited,history.length);M.movePage(0);assert(M.page(state).latest);
for(let i=0;i<20;i++){history.push({id:'appended-'+i,type:'chat',character_id:'n',content:'A new event unfolds at port '+i+'.'});const updated=M.archiveIndex(M.meta(comp,state,history));assert.equal(updated.entries.length,history.length);}
assert(M.page(state).latest);assert.equal(M.page(state).total,history.length);
const edit=history.findIndex(m=>m.id==='turn-2000');history[edit]={...history[edit],content:'The relic is now stored at CobaltPier. '+filler};const changed=M.meta(comp,state,history);
assert(!M.searchArchive(changed,M.words('ZirconVault'),new Set()).some(e=>e.index===edit));assert(M.searchArchive(changed,M.words('CobaltPier'),new Set()).some(e=>e.index===edit));
const snapshot=M.snapshot('narrative-1',history,player,state);assert.equal(snapshot.messageCount,history.length);assert(snapshot.entries.length<=480);
assert(JSON.parse(JSON.stringify(history)).length===history.length);
const html=fs.readFileSync(htmlPath,'utf8');assert(html.includes('slice(historyPage.start,historyPage.end)'));assert(html.includes('historyPage.start+index'));
console.log('PASS: '+words.toLocaleString('en-US')+'-word synthetic history, '+history.length+' entries, '+pages+' bounded chat pages, distant retrieval, 20 appended events, edit invalidation, canonical serialization; '+(Date.now()-start)+'ms in Node test environment.');
