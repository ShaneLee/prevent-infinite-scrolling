// Inject the page script (runs in page context) so it can monkeypatch XHR/fetch/IO
(function(){
  try {
    const s = document.createElement('script');
    s.src = browser.runtime.getURL('inject.js');
    s.onload = function(){ this.remove(); };
    (document.head || document.documentElement).appendChild(s);
  } catch (e) {
    // Fallback for Chrome API compatibility
    try {
      const s2 = document.createElement('script');
      s2.src = chrome.runtime.getURL('inject.js');
      s2.onload = function(){ this.remove(); };
      (document.head || document.documentElement).appendChild(s2);
    } catch (err) {
      console.error('Inject failed', err);
    }
  }
})();
