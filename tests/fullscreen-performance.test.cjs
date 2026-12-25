const assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm');
const f=process.argv[2]||'app/src/main/assets/index.html',dir=path.dirname(f),html=fs.readFileSync(f,'utf8');
assert.equal((html.match(/id="reading-fullscreen-button"/g)||[]).length,1);
assert(html.includes('src="./reading-screen.js"')&&html.includes('Cycle saved response versions')&&!html.includes('title="${hasVersions ? \'Click to cycle versions\''));
let full=false,calls=[],selection=false,listeners={},attributes={},chat={dataset:{},addEventListener:(name,fn)=>listeners[name]=fn},button={setAttribute:(k,v)=>attributes[k]=v,addEventListener:(k,fn)=>listeners.button=fn};
const w={EllipsisNative:{},getSelection:()=>({isCollapsed:!selection,toString:()=>selection?'selected text':''})};
const ctx=vm.createContext({console,window:w,document:{readyState:'complete',documentElement:{dataset:{}},getElementById:id=>id==='chat-window'?chat:button,addEventListener(){}},AndroidFree:{async call(action,payload){calls.push(action);if(action==='setReadingFullscreen'){full=payload.enabled;return String(full);}return JSON.stringify({fullscreen:full});}}});
vm.runInContext(fs.readFileSync(path.join(dir,'reading-screen.js'),'utf8'),ctx);
const screen=w.ReadingScreen;
const prose={closest:()=>null},control={closest:()=>({})};
const ev=(target=prose,extra={})=>({isPrimary:true,button:0,pointerId:1,clientX:20,clientY:100,timeStamp:300,target,...extra});
const tick=()=>new Promise(r=>setImmediate(r));
(async()=>{
 await tick();listeners.pointerdown(ev());listeners.pointerup(ev(prose,{timeStamp:380}));await tick();assert(full&&attributes['aria-pressed']==='true');
 listeners.pointerdown(ev());listeners.pointerup(ev(prose,{timeStamp:380}));await tick();assert(!full);
 for(const kind of ['scroll','move','long','control','selection','cancel']){
  const before=calls.length;selection=kind==='selection';
  const event=ev(kind==='control'?control:prose);listeners.pointerdown(event);
  if(kind==='scroll')listeners.scroll();if(kind==='move')listeners.pointermove(ev(prose,{clientY:150}));if(kind==='cancel')listeners.pointercancel();
  listeners.pointerup(ev(event.target,{timeStamp:kind==='long'?900:380}));await tick();assert.equal(calls.length,before,kind);selection=false;
 }
 listeners.button();await tick();assert(full);await screen.set(false);
 const vm2=vm.createContext({console,URL,Map,Set,WeakMap,Date,JSON,Math,Promise,setTimeout,clearTimeout,AbortController,DOMException,performance});
 vm.runInContext(['story-memory.js','mobile-agents.js'].map(x=>fs.readFileSync(path.join(dir,x),'utf8')).join('\n')+'\nthis.M=StoryMemory;this.A=MobileAgents;',vm2);
 const {M,A}=vm2;const history=Array.from({length:5000},(_,i)=>({id:String(i),type:'chat',character_id:'n',content:'Common clue '+(i%9?'lantern ':'harbor ')+(i%8?'key ':'map ')+'record '+i}));history[4998].type='dm';history[4997].isHidden=true;
 const recent=A.recentPublic(history,6),reference=A.publicMessages(history).slice(-6);assert.deepEqual(Array.from(recent),Array.from(reference));
 const meta={id:'n',storyId:'s',history,player:{id:'p'}},idx=M.archiveIndex(meta),query=new Set(['common','clue','lantern','harbor','map','key']),excluded=new Set(idx.keys.slice(12,17)),scores=new Map();
 for(const w of query){const p=idx.postings.get(w)||[];for(const i of p)if(i<idx.history.length-12&&!excluded.has(idx.keys[i]))scores.set(i,(scores.get(i)||0)+1+Math.log(1+idx.history.length/(p.length||1)));}
 const ref=[...scores].sort((a,b)=>b[1]-a[1]||b[0]-a[0]).slice(0,8).map(([i])=>i);
 assert.deepEqual(Array.from(M.searchArchive(meta,query,excluded),x=>x.index),ref);
 console.log('PASS: two reading taps toggle and restore; scrolling, controls, selection, long presses and cancel never toggle; explicit version button; exact top-eight archive ranking and bounded recent public history.');
})().catch(e=>{console.error(e);process.exit(1)});
