const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const dir=path.dirname(process.argv[2]);
const ctx=vm.createContext({console,Map,Set,Date,JSON,Math,Promise,setTimeout,clearTimeout,AbortController,DOMException,URL});
ctx.window=ctx;ctx.GenerationOptions={lengthRule:()=> 'Continue in paragraphs.',styleRule:()=> 'Use plain prose.'};ctx.MobileEdition={profile:()=> 'full'};
for(const [f,name,alias] of [['story-quality.js','StoryQuality','Q'],['mobile-agents.js','MobileAgents','A'],['story-memory.js','StoryMemory','M']])vm.runInContext(fs.readFileSync(path.join(dir,f),'utf8')+'\nthis.'+alias+'='+name,ctx);
const {A,M}=ctx,player={id:'p',name:'Traveler',is_user:true},narrator={id:'n',name:'Narrator',is_narrator:true};
const state={id:'story',narrativeId:'n',apiProvider:'koboldcpp',koboldcpp_context_size:32768,characters:[player,narrator],reader_pins:'The compass is copper.',static_entries:[],chat_history:[]};
const initial=[{id:'open',type:'chat',character_id:'n',content:'At the ferry office, Mira is the ferrymaster. Joren works at the north pier.'},{id:'a',type:'chat',character_id:'p',content:'Switch off the terminal.'},{id:'b',type:'chat',character_id:'n',content:'The terminal went dark. The corridor remains open.'}];
const history=[...initial];
for(let i=0;i<60;i++){
 history.push({id:'a'+i,type:'chat',character_id:'p',content:'Ask about the records at berth '+i+'.'});
 history.push({id:'b'+i,type:'chat',character_id:'n',content:'Berth '+i+' holds a freight crate bound for port '+i+'. The clerk identifies it as delivery '+i+'. '+Array.from({length:18},(_,k)=>'Record '+i+'/'+k+' identifies an item listed on the manifest, with a specific route and recipient.').join(' ')});
}
history.push({id:'secret',type:'chat',character_id:'n',exclusive_to_char_id:'other',content:'PRIVATE_TOKEN'},{id:'final',type:'chat',character_id:'p',content:'Inspect the pass without taking it.'});
const meta=()=>M.meta({charToAct:narrator,system_prompt:'Continue the original maritime story.'},state,history);
assert.equal(A.contextLimit(state),4096);A.setServerContext(state,32768,'reported');assert.equal(A.contextLimit(state),4096);
let lengths=[];for(const size of [4096,8192,16384,32768]){
 A.setServerContext(state,size);assert.equal(A.contextLimit(state),size);const m=meta(),r=M.render(m,512);
 assert(r.text.includes('Inspect the pass without taking it.'));assert(r.text.includes('The compass is copper.'));assert(!r.text.includes('PRIVATE_TOKEN'));assert(r.text.length<=M.budget(state,512));assert(M.confirmedConditions(m).includes('terminal'));lengths.push(r.text.length);
 assert(M.invalidTurn('You take the pass from the counter. The blue seal is visible.',m).includes('forbidden'));
}
assert(lengths[1]>lengths[0]*1.3,JSON.stringify(lengths));assert(lengths[2]>lengths[1],JSON.stringify(lengths));assert(lengths[3]>=lengths[2],JSON.stringify(lengths));
assert.equal(A.contextLimit({...state,koboldcpp_context_size:8192}),8192);
console.log('PASS: allocated versus reported capacity, 4K/8K/16K/32K actual prompt growth '+lengths.join('/')+' chars, privacy, author pins, exact latest action, old persistent equipment state and forbidden-action detection.');
