/* Native reading fullscreen. A stationary single tap on the reading surface
 * toggles system bars; controls, scrolls, text selection and long presses don't. */
(function(){
    'use strict';
    let full=false, busy=false, touch=null;
    const excluded='button,a,input,textarea,select,label,summary,[role="button"],[contenteditable="true"],[data-action],.bubble-header,.reader-choice-panel,.reader-draft-review,img,video,audio';
    const blocked=t=>!t||typeof t.closest!=='function'||!!t.closest(excluded);
    const selected=()=>{try{return !window.getSelection().isCollapsed&&!!String(window.getSelection()).trim();}catch{return false;}};
    const qualified=(start,end)=>!!start&&start.id===end.pointerId&&Math.hypot(end.clientX-start.x,end.clientY-start.y)<=9&&end.timeStamp-start.time<=350&&!start.moved&&!blocked(end.target)&&!selected();
    const update=()=>{
        document.documentElement.dataset.readingFullscreen=String(full);
        const button=document.getElementById('reading-fullscreen-button');
        if(button){button.setAttribute('aria-pressed',String(full));button.setAttribute('aria-label',full?'Show phone status bar':'Fullscreen reading');button.title=full?'Show phone status bar':'Fullscreen reading';}
    };
    async function layout(){return JSON.parse(await AndroidFree.call('readingLayout'));}
    async function sync(){try{const data=await layout();full=!!data.fullscreen;update();return data;}catch{return null;}}
    async function set(enabled){
        if(busy||!window.EllipsisNative)return false;
        busy=true;
        try{await AndroidFree.call('setReadingFullscreen',{enabled:!!enabled});full=!!enabled;update();return true;}
        catch(e){console.warn('Reading fullscreen unavailable');return false;}
        finally{busy=false;}
    }
    function toggle(){return set(!full);}
    function attach(){
        const chat=document.getElementById('chat-window'),button=document.getElementById('reading-fullscreen-button');
        if(!window.EllipsisNative){if(button)button.hidden=true;return;}
        if(!chat||chat.dataset.readingTapBound)return;
        chat.dataset.readingTapBound='true';
        button?.addEventListener('click',toggle);
        chat.addEventListener('pointerdown',e=>{
            if(!e.isPrimary||e.button!==0||blocked(e.target)||selected()){touch=null;return;}
            touch={id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp,moved:false};
        },{passive:true});
        chat.addEventListener('pointermove',e=>{if(touch?.id===e.pointerId&&Math.hypot(e.clientX-touch.x,e.clientY-touch.y)>9)touch.moved=true;},{passive:true});
        chat.addEventListener('pointercancel',()=>{touch=null;},{passive:true});
        chat.addEventListener('scroll',()=>{if(touch)touch.moved=true;},{passive:true});
        chat.addEventListener('pointerup',e=>{const start=touch;touch=null;if(qualified(start,e))toggle();},{passive:true});
        document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
        sync();
    }
    window.ReadingScreen=Object.freeze({toggle,set,sync,layout,qualified,attach});
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',attach,{once:true});else attach();
})();
