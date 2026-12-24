/* Shared narrative generation rules. No output limits or formatting are applied to agents. */
const GenerationOptions = {
  length(s){return ['normal','short','medium','long','novel'].includes(s?.responseLength)?s.responseLength:'normal';},
  style(s){return ['prose','roleplay'].includes(s?.responseStyle)?s.responseStyle:'normal';},
  chance(v){const n=Number(v);return Number.isFinite(n)?Math.min(100,Math.max(0,n)):0;},
  roll(v,random=Math.random){const p=this.chance(v);return p===100||(p>0&&random()*100<p);},
  lengthRule(s){return ({normal:'Choose a natural length for this scene.',short:'Write 1–2 complete sentences only.',medium:'Write 3–6 complete sentences.',long:'Write 2–4 substantial paragraphs, with complete sentences and natural pacing.',novel:'Write immersive long-form creative prose, advancing the scene with several developed paragraphs.'})[this.length(s)];},
  styleRule(s){return ({normal:'Use the natural narrative style of the story and example dialogue.',prose:'Write narration as plain prose and speech inside double quotation marks. Do not surround actions with asterisks.',roleplay:'Write actions and narration inside single asterisks; write spoken dialogue as plain text without surrounding quotation marks.'})[this.style(s)];},
  system(s,char){const base=String(s?.system_prompt||'You are a storyteller.');const specific=String(char?.model_instructions||'');return this.fill(specific&&specific!==base?base+'\n\nCharacter instructions:\n'+specific:base,{character_name:char?.name||'the character',user_character:s?.characters?.find(c=>c.is_user)?.name||'the player'});},
  fill(template,values){return String(template||'').replace(/\{([a-z_]+)\}/gi,(match,key)=>Object.prototype.hasOwnProperty.call(values,key)?String(values[key]??''):match);},
  custom(s,key,values){const v=s?.[key];let original;try{original=UTILITY.getHardcodedSystemPrompts()[key];}catch{}return typeof v==='string'&&v.trim()&&v!==original?this.fill(v,values):'';},
  event(s){return String(s?.event_master_prompt||'').trim();},
  consumeEvent(s,used){if(used&&s.event_master_prompt===used){s.event_master_prompt='';}},
  visualEnabled(s,manual=false){return !!s&&(manual||this.chance(s.visual_master_probability)>0)&&(typeof UIManager==='undefined'||typeof UIManager.isImageGenEnabled!=='function'||UIManager.isImageGenEnabled());},
  // Keep paragraph breaks and avoid turning unmarked narration into dialogue.
  format(text,style){
    const t=String(text||'');if(!t||style==='normal')return t;
    const clean=t.replace(/\*\s*\(/g,'*').replace(/\)\s*\*/g,'*').replace(/\(\*/g,'*').replace(/\*\)/g,'*');
    // Preserve structured status markers verbatim for Journal/Inventory to parse.
    const parts=clean.split(/(\[STATE:[^\]]*\])/gi);
    return parts.map(part=>{
      if(/^\[STATE:/i.test(part))return part;
      if(style==='prose'){
        if(!/(^|\s)\*[^*\n]+\*(?=\s|$|[.,!?])/m.test(part))return part;
        return part.split(/(\n\s*\n)/).map(par=>{
          if(/^\s*$/.test(par)||!/(^|\s)\*[^*\n]+\*(?=\s|$|[.,!?])/m.test(par))return par;
          return par.split(/(\*[^*\n]+\*)/).map((seg,i)=>{
            if(i%2)return seg.slice(1,-1);
            const val=seg.trim();if(!val||/["“”]/.test(val)||/^\W+$/.test(val))return seg;
            return seg.replace(/\S(?:[\s\S]*\S)?/,v=>'"'+v+'"');
          }).join('');
        }).join('');
      }
      if(style==='roleplay'){
        if(!/["“”]/.test(part)) return /\*[^*\n]+\*/.test(part)?part:part.split(/(\n\s*\n)/).map(p=>p.trim()?'*'+p.trim()+'*':p).join('');
        return part.split(/(["“][^"“”]*["”])/).map((seg,i)=>{
          if(i%2)return seg.slice(1,-1);
          if(!seg.trim()||/\*[^*]+\*/.test(seg))return seg;
          return seg.split(/(\n\s*\n)/).map(p=>p.trim()?p.replace(/\S(?:[\s\S]*\S)?/,v=>'*'+v+'*'):p).join('');
        }).join('');
      }
      return part;
    }).join('');
  },
  // Enforce maximum length only at clear completed boundaries; never cut a status marker.
  limit(text,s){
    const t=String(text||'').trim();if(!t||/\[STATE:/i.test(t))return t;
    const mode=this.length(s);
    if(mode==='short'||mode==='medium'){
      const max=mode==='short'?2:6;let ends=[];
      for(const m of t.matchAll(/[.!?…]+[”’"'»\])}*_~`]*(?=\s|$)/gu)){
        const end=m.index+m[0].length;
        if(!/\b(?:Mr|Mrs|Ms|Dr|Prof|St|vs|e\.g|i\.e)\.[”’"'»\])}*_~`]*$/i.test(t.slice(Math.max(0,end-15),end)))ends.push(end);
      }
      if(ends.length>max){const cut=t.slice(0,ends[max-1]);if((cut.match(/"/g)||[]).length%2===0&&(cut.match(/(?<!\*)\*(?!\*)/g)||[]).length%2===0)return cut;}
    }
    if(mode==='long'){const p=t.split(/\n\s*\n/);if(p.length>4&&/[.!?…]["”'*\])]*$/.test(p[3].trim()))return p.slice(0,4).join('\n\n');}
    return t;
  }
};
