(function(){
  'use strict';

  // Configuration
  const MAX_ITEMS = 50; // maximum number of auto-loaded items before stopping
  const CHECK_INTERVAL = 500; // ms
  const SITE_SELECTORS = [
    // YouTube feed/video lists
    'ytd-video-renderer',
    'ytd-grid-video-renderer',
    'ytd-rich-item-renderer',
    // Reddit posts
    'div[data-testid="post-container"]',
    'article'
  ];

  // Heuristic to match requests that load more content
  const REQUEST_BLOCK_PATTERNS = [
    'browse', // youtubei browse
    'continuation',
    'next',
    '/api/morechildren',
    '/comments/',
    '.json',
    'reddit.com',
    '/youtubei/v1/browse'
  ];

  // State
  window.__preventInfinite = window.__preventInfinite || {};
  const state = window.__preventInfinite;
  state.disabled = false;
  state._storedObservers = state._storedObservers || [];
  state._originals = state._originals || {};

  // Utility: count visible items based on selectors
  function countItems() {
    let count = 0;
    SITE_SELECTORS.forEach(sel => {
      try { count += document.querySelectorAll(sel).length; } catch (e) {}
    });
    return count;
  }

  // Patch IntersectionObserver to keep track of instances so they can be disconnected
  (function patchIO(){
    try {
      if (state._originals.IntersectionObserver) return; // already patched
      state._originals.IntersectionObserver = window.IntersectionObserver;
      const Original = window.IntersectionObserver;
      function Wrapped(callback, options){
        const inst = new Original(function(entries, obs){
          callback(entries, obs);
        }, options);
        // store instance for later disconnect
        state._storedObservers.push(inst);
        return inst;
      }
      Wrapped.prototype = Original.prototype;
      Wrapped.toString = function(){ return Original.toString(); };
      window.IntersectionObserver = Wrapped;
    } catch (e) {
      console.warn('IntersectionObserver patch failed', e);
    }
  })();

  // Patch addEventListener to track scroll listeners
  (function patchAddEvent(){
    try {
      if (state._originals.addEventListener) return;
      state._originals.addEventListener = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function(type, listener, options){
        if (type === 'scroll') {
          // store but still attach so site behaves normally until we disable
          state._storedObservers.push({ type: 'scroll', target: this, listener });
        }
        return state._originals.addEventListener.call(this, type, listener, options);
      };
    } catch (e) {
      console.warn('addEventListener patch failed', e);
    }
  })();

  // Patch fetch to optionally block continuation requests
  (function patchFetch(){
    try {
      if (state._originals.fetch) return;
      state._originals.fetch = window.fetch;
      window.fetch = async function(input, init){
        try{
          const url = (typeof input === 'string') ? input : (input && input.url) || '';
          if (state.disabled && REQUEST_BLOCK_PATTERNS.some(p => url.includes(p))) {
            console.debug('Prevented fetch to', url);
            return new Response('{}', { status: 200, headers: { 'Content-Type':'application/json' } });
          }
        } catch(e){}
        return state._originals.fetch.call(this, input, init);
      };
    } catch (e) {
      console.warn('fetch patch failed', e);
    }
  })();

  // Patch XHR open/send to detect requests
  (function patchXHR(){
    try {
      if (state._originals.XHRopen) return;
      state._originals.XHRopen = XMLHttpRequest.prototype.open;
      state._originals.XHRsend = XMLHttpRequest.prototype.send;

      XMLHttpRequest.prototype.open = function(method, url){
        this.__urlPreventInfinite = url;
        return state._originals.XHRopen.apply(this, arguments);
      };

      XMLHttpRequest.prototype.send = function(body){
        try{
          const url = this.__urlPreventInfinite || '';
          if (state.disabled && REQUEST_BLOCK_PATTERNS.some(p => url.includes(p))) {
            console.debug('Prevented XHR to', url);
            // Simulate an empty successful response and abort the real send
            this.abort();
            // Fire ready state change with status 204 on a microtask so site sees completion
            setTimeout(()=>{
              try{
                this.readyState = 4;
                if (typeof this.onreadystatechange === 'function') this.onreadystatechange();
                const ev = new Event('load');
                this.dispatchEvent(ev);
              }catch(e){}
            },0);
            return;
          }
        }catch(e){}
        return state._originals.XHRsend.apply(this, arguments);
      };
    } catch (e) {
      console.warn('XHR patch failed', e);
    }
  })();

  function disableInfiniteScroll() {
    if (state.disabled) return;
    state.disabled = true;
    // Disconnect intersection observers
    try {
      state._storedObservers.forEach(o => {
        try { if (o && typeof o.disconnect === 'function') o.disconnect(); }
        catch(e){}
      });
    } catch (e){}
    // Keep storedObservers around in case we want to re-enable
    showBanner();
    console.info('Infinite loading prevented by Prevent Infinite Scroll extension');
  }

  function enableInfiniteScroll() {
    if (!state.disabled) return;
    state.disabled = false;
    // Restore prototypes if possible
    try {
      if (state._originals.IntersectionObserver) window.IntersectionObserver = state._originals.IntersectionObserver;
      if (state._originals.addEventListener) EventTarget.prototype.addEventListener = state._originals.addEventListener;
      if (state._originals.fetch) window.fetch = state._originals.fetch;
      if (state._originals.XHRopen) {
        XMLHttpRequest.prototype.open = state._originals.XHRopen;
        XMLHttpRequest.prototype.send = state._originals.XHRsend;
      }
    } catch (e) { console.warn('Error restoring originals', e); }
    removeBanner();
    // Clear stored observers - new ones will be created by site when user scrolls
    state._storedObservers = [];
    console.info('Infinite loading re-enabled');
  }

  // Banner UI
  const BANNER_ID = '__prevent_inf_banner';
  function showBanner(){
    if (document.getElementById(BANNER_ID)) return;
    const banner = document.createElement('div');
    banner.id = BANNER_ID;
    banner.style.position = 'fixed';
    banner.style.left = '10px';
    banner.style.bottom = '10px';
    banner.style.zIndex = 2147483647;
    banner.style.background = 'rgba(0,0,0,0.85)';
    banner.style.color = '#fff';
    banner.style.padding = '10px 12px';
    banner.style.borderRadius = '8px';
    banner.style.fontFamily = 'system-ui, sans-serif';
    banner.style.fontSize = '13px';
    banner.style.boxShadow = '0 2px 8px rgba(0,0,0,0.5)';
    banner.innerText = 'Auto-loading blocked to prevent infinite scroll.';

    const btn = document.createElement('button');
    btn.innerText = 'Load more once';
    btn.style.marginLeft = '10px';
    btn.style.padding = '6px 8px';
    btn.style.borderRadius = '6px';
    btn.style.border = 'none';
    btn.style.cursor = 'pointer';
    btn.onclick = function(){
      // temporarily allow a single fetch: re-enable, then re-disable after short delay
      enableInfiniteScroll();
      setTimeout(()=>{
        // small delay to allow site to load content triggered by user scroll
        // then disable again
        disableInfiniteScroll();
      }, 2000);
    };

    const reEnable = document.createElement('button');
    reEnable.innerText = 'Re-enable scrolling';
    reEnable.style.marginLeft = '8px';
    reEnable.style.padding = '6px 8px';
    reEnable.style.borderRadius = '6px';
    reEnable.style.border = 'none';
    reEnable.style.cursor = 'pointer';
    reEnable.onclick = function(){ enableInfiniteScroll(); };

    banner.appendChild(btn);
    banner.appendChild(reEnable);

    document.documentElement.appendChild(banner);
  }
  function removeBanner(){
    const b = document.getElementById(BANNER_ID);
    if (b) b.remove();
  }

  // Monitor DOM and count items. When threshold exceeded, disable infinite scroll
  let lastCount = 0;
  const interval = setInterval(()=>{
    try{
      const c = countItems();
      if (c !== lastCount) lastCount = c;
      if (c >= MAX_ITEMS) {
        disableInfiniteScroll();
        clearInterval(interval);
      }
    }catch(e){/* ignore */}
  }, CHECK_INTERVAL);

  // Also watch for mutations in case items are added quickly
  try{
    const mo = new MutationObserver((mutations)=>{
      const c = countItems();
      if (c >= MAX_ITEMS) {
        disableInfiniteScroll();
        mo.disconnect();
        try{ clearInterval(interval); }catch(e){}
      }
    });
    mo.observe(document.documentElement || document, { childList: true, subtree: true });
  }catch(e){}

  // Expose a small API for debugging
  window.preventInfinite = {
    disable: disableInfiniteScroll,
    enable: enableInfiniteScroll,
    status: () => ({ disabled: state.disabled, items: countItems() })
  };

})();
