/* Free API Classic only. No account, payment, key, or paid fallback. */
(() => {
    'use strict';
    const endpoint = 'https://image.pollinations.ai/prompt/';
    const waitKey = 'ellipsislm-pollinations-next-allowed';
    const minInterval = 45000;
    let active = false;
    let nextAllowed = 0;
    function nextRequestTime() {
        try { return Math.max(nextAllowed, Number(localStorage.getItem(waitKey)) || 0); }
        catch { return nextAllowed; }
    }
    function setCooldown(ms) {
        nextAllowed = Date.now() + ms;
        try { localStorage.setItem(waitKey, String(nextAllowed)); } catch {}
    }
    function dimensions(width, height) {
        let w = Number(width) || 512, h = Number(height) || 512;
        if (!Number.isFinite(w) || w <= 0) w = 512;
        if (!Number.isFinite(h) || h <= 0) h = 512;
        const scale = Math.min(1, 768 / Math.max(w, h));
        return [Math.max(64, Math.min(768, Math.round(w * scale))), Math.max(64, Math.min(768, Math.round(h * scale)))];
    }
    async function generate(prompt, options = {}) {
        const input = String(prompt || '').trim();
        if (!input) throw new Error('Enter an image prompt first.');
        if (active) throw new Error('A free image is already generating. Wait for it to finish.');
        const remaining = Math.ceil((nextRequestTime() - Date.now()) / 1000);
        if (remaining > 0) throw new Error('Free image limit: wait ' + remaining + ' seconds before generating another image.');
        const [width, height] = dimensions(options.width, options.height);
        const url = new URL(endpoint + encodeURIComponent(input));
        url.search = new URLSearchParams({width: String(width), height: String(height), seed: String(crypto.getRandomValues(new Uint32Array(1))[0] % 2147483647)}).toString();
        if (url.href.length > 7000) throw new Error('The image prompt is too long for the free provider. Shorten it and try again.');
        active = true;
        setCooldown(minInterval);
        try {
            const response = await fetch(url.href, {
                method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer',
                signal: AbortSignal.timeout(Math.max(30000, Math.min(600000, Number(options.timeoutMs) || 120000)))
            });
            if (response.status === 402 || response.status === 429) {
                const value = response.headers.get('Retry-After');
                const seconds = value ? (Number.isFinite(Number(value)) ? Number(value) : Math.ceil((Date.parse(value) - Date.now())/1000)) : 45;
                const delay = Math.max(45, Number.isFinite(seconds) ? seconds : 45);
                setCooldown(delay * 1000);
                throw new Error('Pollinations free limit reached. Wait ' + delay + ' seconds and try again. No payment is needed.');
            }
            if (!response.ok) throw new Error('Pollinations Classic is unavailable (HTTP ' + response.status + '). Try later; no paid service was used.');
            const mime = (response.headers.get('content-type') || '').toLowerCase();
            if (!/^image\/(jpeg|png|webp)(;|$)/.test(mime)) throw new Error('The free provider did not return a supported image. No image was saved.');
            const blob = await response.blob();
            if (!blob.size || blob.size > 20 * 1024 * 1024) throw new Error('The free provider returned an empty or oversized image.');
            return blob;
        } catch (error) {
            if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new Error('Pollinations timed out. Wait for the free cooldown and try again.');
            if (error instanceof TypeError) throw new Error('Could not reach Pollinations. Check your internet connection and try again later.');
            throw error;
        } finally {
            active = false;
        }
    }
    async function trackedGenerate(prompt,options={}){
        const started=performance.now(),[width,height]=dimensions(options.width,options.height);
        let outcome='error',bytes=null,mime=null;
        try{const blob=await generate(prompt,options);outcome='success';bytes=blob.size;mime=blob.type;return blob;}
        catch(e){const detail=String(e?.message||'');outcome=/limit|wait |already generating/i.test(detail)?'rate-limited':/timed out/i.test(detail)?'timeout':/reach|internet/i.test(detail)?'network':/HTTP|unavailable/i.test(detail)?'provider-error':/supported image|oversized|empty/i.test(detail)?'invalid-image':'error';throw e;}
        finally{try{if(typeof Diagnostics!=='undefined')Diagnostics.recordImage({provider:'pollinations',outcome,elapsedMs:performance.now()-started,width,height,bytes,mime});}catch{}}
    }
    window.EllipsisPollinations = Object.freeze({generate:trackedGenerate, dimensions});
})();
