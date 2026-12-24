const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const htmlPath=process.argv[2]||'app/src/main/assets/index.html',dir=path.dirname(htmlPath);
const html=fs.readFileSync(htmlPath,'utf8'),mobile=fs.readFileSync(path.join(dir,'mobile-edition.js'),'utf8'),world=fs.readFileSync(path.join(dir,'world-discovery.js'),'utf8');
let id=0,localCalls=0,network=[],saved=0;let state={apiProvider:'koboldcpp',static_entries:[]};let library={active_narrative_id:'story1'};
const storage={getItem:k=>storage[k]||null,setItem:(k,v)=>storage[k]=v,removeItem:k=>delete storage[k]};
const env=vm.createContext({console,URL,Date,JSON,AbortController,DOMException,Set,Map,localStorage:storage,window:{EllipsisNative:{}},StateManager:{data:{globalSettings:{mobilePerformance:'fast'}},getState:()=>state,getLibrary:()=>library},AndroidFree:{call:async(action,{url})=>{
 assert.equal(action,'worldGet');network.push(url);const u=new URL(url);
 assert(!url.includes('PRIVATE_OC')&&!url.includes('private-backstory'));
 if(u.hostname==='naruto-official.com'||u.hostname==='www.harrypotter.com')throw Error('Publisher blocked');
 if(u.searchParams.get('prop')){const titles=u.searchParams.get('titles').split('|');return JSON.stringify({query:{pages:titles.map(t=>({title:t,extract:'This retrieved factual reference describes the setting and established details: '+t+'.',fullurl:u.origin+'/wiki/'+encodeURIComponent(t)}))}});}
 return JSON.stringify({query:{search:[{title:'Reference A',snippet:'A source summary for a world.'}]}});
}},APIService:{callAI:async(prompt)=>{localCalls++;assert(prompt.includes('PRIVATE_OC'));assert(prompt.includes('REFERENCE DATA'));assert(prompt.includes('ORIGINAL, non-canonical'));return 'The messenger arrives with a new request. What will you do next?';}},ReactiveStore:{state,forceSave:async()=>saved++,getCharacter:()=>null},UTILITY:{uuid:()=>String(++id),getDefaultUserCharacter:()=>({id:'player',name:'You',description:'DEMO STORY',is_user:true,is_active:true}),getDefaultStorySettings:()=>({}),truncateShortDescription:s=>s.slice(0,100),stripThinking:s=>s},DOMParser:class{parseFromString(s){return {querySelectorAll:()=>[],body:{textContent:String(s).replace(/<[^>]*>/g,'')}}}}});
const a=html.indexOf('            _convertV2toEllipsis(v2Data) {'),b=html.indexOf('\n            /**',a);
assert(a>0&&b>a);
vm.runInContext('const ImportExportService={_createEmptyEllipsisStory:()=>({id:UTILITY.uuid(),characters:[],dynamic_entries:[],narratives:[],scenarios:[]}),_createEmptyEllipsisNarrative:()=>({id:UTILITY.uuid(),name:"Imported",state:{chat_history:[],static_entries:[]}}),'+html.slice(a,b)+'};\n'+mobile+'\n'+world+'\nthis.W=WorldDiscovery;',env);
(async()=>{
 const W=env.W;
 assert(W.catalog.length>=10);
 // Full 5,000-word story setup: no character caps, no silent save-time truncation.
 const inputs=Object.fromEntries(W.fields.map(([id,key])=>[id,{value:Array.from({length:1000},(_,i)=>key+'word'+i).join(iSeparator(key)),setAttribute(k,v){this[k]=v;},focus(){this.focused=true;}}]));
 function iSeparator(key){return key==='persona'?'\n':' ';}
 const counters=Object.fromEntries(W.fields.map(([id])=>[id+'-count',{textContent:'',classList:{toggle(){}}}]));
 const nodes={...inputs,...counters,'world-ai-opening':{checked:true},'world-auto-lore':{checked:true},'world-result':{textContent:''}};
 env.document={getElementById:id=>nodes[id]};
 assert(W.validateForm());const long=W.getForm();
 for(const [id,key] of W.fields){assert.equal(W.wordCount(long[key]),1000,key);assert.equal(long[key],inputs[id].value,key);assert(counters[id+'-count'].textContent.includes('1,000 / 1,000'));}
 const world=W.catalog.find(w=>w.id==='azur-lane'),longStory=W.buildStory(world,long,[],'An original opening.');
 assert.equal(longStory.characters[0].name,long.name);assert.equal(longStory.characters[0].description,long.persona);
 const metadata=longStory.world_discovery.userInput;
 for(const [,key] of W.fields)assert.equal(metadata[key],long[key],key);
 assert.deepEqual(JSON.parse(JSON.stringify(longStory.narratives[0].state.world_discovery.userInput)),JSON.parse(JSON.stringify(metadata)));
 const titles=['Player character name','Player character background','Selected era and location','Original adventure idea','Requested canon topics (user notes, not verified canon)'];
 W.fields.forEach(([,key],i)=>{const saved=longStory.static_entries.filter(e=>e.setup_field===titles[i]).sort((a,b)=>a.setup_part-b.setup_part).map(e=>e.content).join('');assert.equal(saved,long[key],key);});
 const prompt=W.openingPrompt(world,long,[]);
 for(const [,key] of W.fields){assert(prompt.includes(key+'word0'));assert(prompt.includes(key+'word999'));}
 assert(prompt.length<6500);
 inputs['world-idea'].value+=' oneMore';assert(!W.validateForm());assert(inputs['world-idea'].focused);assert.equal(W.wordCount(inputs['world-idea'].value),1001);assert(nodes['world-result'].textContent.includes('over the limit'));
 inputs['world-focus'].value='Enterprise, Belfast\nSakura Empire, Enterprise; '+('private words '.repeat(60))+'\nRoyal Navy';
 assert.deepEqual(Array.from(W.getForm().focus),['Enterprise','Belfast','Sakura Empire','Royal Navy']);
 assert.equal(W.getForm().focusText,inputs['world-focus'].value);
 for(const [id] of W.fields){const tag=html.match(new RegExp('<textarea[^>]+id="'+id+'"'+'[^>]*>'))?.[0];assert(tag&&!tag.includes('maxlength='),id);}
 assert(html.includes('author-editor-panel')&&world!==null);

 const form={name:'PRIVATE_OC',persona:'private-backstory',era:'Original timeline',idea:'An original assignment',focus:[],generate:true,auto:true};
 for(const id of ['naruto','harry-potter','azur-lane']){
  const w=W.catalog.find(w=>w.id===id);
  const result=await W.retrieve(w);
  assert(result.refs.length>=2,id);
  assert(result.refs.some(r=>r.source.includes('community wiki')));
  assert(result.refs.every(r=>r.url.startsWith('https://')));
  const opening=await W.generateOpening(w,form,result.refs,new AbortController().signal);
  assert(opening.generated);
  const story=W.buildStory(w,form,result.refs,opening.text);
  assert.equal(story.characters[0].name,form.name);
  assert.equal(story.characters[0].description,form.persona);
  assert(!JSON.stringify(story).includes('DEMO STORY'));
  assert.equal(story.characters[1].is_narrator,true);
  assert(story.narratives[0].state.static_entries.some(e=>e.source_url));
  assert.equal(story.narratives[0].state.world_discovery.worldId,id);
  assert.equal(story.narratives[0].state.chat_history.at(-1).content,opening.text);
  assert(story.creator_notes.includes('Sources:'));
 }
 assert.equal(localCalls,3);
 const w=W.catalog[0],before=network.length;
 const cached=await W.retrieve(w);assert(cached.cached);assert.equal(network.length,before);
 state.apiProvider='openrouter';assert(!(await W.generateOpening(w,form,[],new AbortController().signal)).generated);assert.equal(localCalls,3);
 state.apiProvider='koboldcpp';state.world_discovery={worldId:'naruto',auto:true,refs:[]};
 await W.prefetch('PRIVATE_OC meets Kakashi Hatake',state);
 assert(state.static_entries.some(e=>e.source_title==='Kakashi Hatake'));
 assert(saved>0);assert(network.every(u=>!u.includes('PRIVATE_OC')));
 const prior=network.length;await W.prefetch('Sakura Haruno',state);assert.equal(network.length,prior);
 assert(html.includes('WorldDiscovery.prefetch')&&html.includes('world_discovery: JSON.parse')&&html.includes('id="world-discovery-modal"'));
 assert.equal(W.validLink('https://evil.example/x','https://en.wikipedia.org/wiki/'),'');
 assert.equal(W.validLink('javascript:alert(1)','https://en.wikipedia.org/wiki/'),'');
 const custom=W.custom('A Fantasy World');assert.equal(custom.id,'custom');assert.equal(custom.wiki,undefined);
 console.log('PASS: Naruto, Harry Potter and Azur Lane simulated multi-source lookup, attribution, local-only original opening, OC isolation, offline fallback, cache, background topic lookup, persistence and UI anchors.');
})().catch(e=>{console.error(e);process.exit(1)});
