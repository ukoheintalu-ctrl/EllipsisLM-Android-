const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'ell-profiles-')),home=path.join(root,'home'),bin=path.join(root,'bin'),local=path.join(home,'ellipsislm-local'),models=path.join(local,'models'),repo=path.join(local,'koboldcpp');
const installer=path.resolve(__dirname,'../termux/install-kobold.sh'),asset=path.join(path.dirname(process.argv[2]),'kobold-install.sh');
assert.equal(fs.readFileSync(installer,'utf8'),fs.readFileSync(asset,'utf8'));
const env={...process.env,HOME:home,PREFIX:root,PATH:bin+':'+process.env.PATH};
for(const dir of [bin,models,repo])fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(path.join(repo,'koboldcpp.py'),'stub');fs.writeFileSync(path.join(repo,'koboldcpp.so'),'stub');
const tool=(name,body)=>fs.writeFileSync(path.join(bin,name),'#!/bin/bash\nset -eu\n'+body+'\n',{mode:0o755});
tool('uname','echo Android');
tool('curl','exit 1');
tool('wget','for arg in "$@"; do case "$arg" in --output-document=*) file="${arg#*=}";; esac; done; printf "fixture" > "$file"; echo "$file" >> "$HOME/downloaded"');
tool('sha256sum','cat >/dev/null; [ "${HASH_FAIL:-0}" = 0 ]');
tool('python','printf "%s\\n" "$@" > "$HOME/launch-args"');
const launch=path.join(home,'start-ellipsislm-kobold.sh');
function run(f,args,input='',extra={}){return spawnSync('bash',[f,...args],{env:{...env,...extra},encoding:'utf8',input,timeout:10000});}
const profiles=[['fast','qwen2.5-3b-instruct-q4_k_m.gguf'],['balanced','Qwen3-4B-Instruct-2507-Q4_K_M.gguf'],['storytelling','L3-8B-Stheno-v3.2-Q4_K_M.gguf']];
try{
 fs.writeFileSync(path.join(models,'gemma-3-1b-it-Q4_K_M.gguf'),'OLD');
 for(const [key,file] of profiles){
   const r=run(installer,[key],'y\n');assert.equal(r.status,0,r.stderr+' '+r.stdout);
   assert(fs.existsSync(path.join(models,file+'.verified')));assert(fs.readFileSync(path.join(home,'launch-args'),'utf8').includes(file));
   assert(fs.readFileSync(path.join(home,'launch-args'),'utf8').includes('--contextsize\n4096\n--threads\n4'));
 }
 assert.equal(fs.readFileSync(path.join(home,'downloaded'),'utf8').trim().split('\n').length,3);
 assert.equal(run(launch,['balanced']).status,0);assert(fs.readFileSync(path.join(home,'launch-args'),'utf8').includes(profiles[1][1]));
 assert.equal(run(launch,[]).status,0);assert(fs.readFileSync(path.join(home,'launch-args'),'utf8').includes(profiles[1][1]));
 for(const c of ['8192','16384','32768']){assert.equal(run(launch,['balanced',c]).status,0);assert(fs.readFileSync(path.join(home,'launch-args'),'utf8').includes('--contextsize\n'+c+'\n--threads\n4'));}
 assert.equal(run(launch,[]).status,0);assert(fs.readFileSync(path.join(home,'launch-args'),'utf8').includes('--contextsize\n32768'));
 assert.equal(run(launch,['storytelling','16384']).status,1);assert.equal(run(launch,['balanced','999999']).status,1);
 assert.equal(run(launch,['1b']).status,1);assert.equal(run(installer,['1b'],'y\n').status,1);
 const before=fs.readFileSync(launch);assert.equal(run(installer,['fast'],'y\n',{HASH_FAIL:'1'}).status,1);assert.deepEqual(fs.readFileSync(launch),before);
 assert.equal(fs.readFileSync(path.join(models,'gemma-3-1b-it-Q4_K_M.gguf'),'utf8'),'OLD');
 assert.equal(run(installer,['fast'],'n\n').status,0);
 assert.equal(fs.readFileSync(path.join(home,'downloaded'),'utf8').trim().split('\n').length,3);
 const html=fs.readFileSync(process.argv[2],'utf8');
 assert.equal((html.match(/data-local-model-panel class=/g)||[]).length,2);
 for(const key of ['fast','balanced','storytelling'])assert(html.includes('value="'+key+'"'));
 console.log('PASS: mocked Termux install and launch for all three models, one download per profile, restart selection, 1B rejection, checksum failure preserves launcher and old models, UI wiring.');
}finally{fs.rmSync(root,{recursive:true,force:true});}
