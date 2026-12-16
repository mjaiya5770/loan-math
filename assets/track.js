/* Loan Math — first-party analytics beacon (no third-party trackers) */
(function () {
  if (location.pathname.indexOf('/admin') === 0) return;
  var EP = 'https://numbernest.site/api/track';
  function sid() {
    try {
      var s = sessionStorage.getItem('nn_sid');
      if (!s) { s = 's' + Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem('nn_sid', s); }
      return s;
    } catch (e) { if (!window.__nnMemSid) window.__nnMemSid = 's' + Math.random().toString(36).slice(2) + Date.now().toString(36); return window.__nnMemSid; } /* NN-AUDIT: per-visitor in-memory id, never a shared constant */
  }
  function uaClass() {
    var w = Math.min(window.innerWidth || 9999, screen.width || 9999);
    if (/Mobi|Android|iPhone/i.test(navigator.userAgent) || w < 640) return 'mobile';
    if (/iPad|Tablet/i.test(navigator.userAgent) || w < 1024) return 'tablet';
    return 'desktop';
  }
  var base = { host: location.hostname, path: location.pathname, session: sid(), referrer: (function () { try { return document.referrer ? new URL(document.referrer).origin : ''; } catch (e) { return ''; } })(), /* NN-AUDIT: origin only, never full URLs/queries */ ua: uaClass() };
  function send(type, extra) {
    var payload = Object.assign({}, base, { type: type }, extra || {});
    var body = JSON.stringify(payload);
    if (navigator.sendBeacon) {
      try { if (navigator.sendBeacon(EP, new Blob([body], { type: 'application/json' }))) return; } catch (e) {} /* NN-AUDIT: a false return now falls through to fetch */
    }
    fetch(EP, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }).catch(function () {});
  }
  send('pageview');
  /* NN-AUDIT (Nov 15, 2026): dwell counts VISIBLE time only — hidden intervals are
     accumulated out, and a repeated final send of the same value is suppressed. */
  var dwellAccum = 0, visSince = document.visibilityState === 'visible' ? Date.now() : null, lastSent = 0;
  function dwell(final) {
    var s = Math.round(dwellAccum + (visSince ? (Date.now() - visSince) / 1000 : 0));
    if (s < 5 || s === lastSent) return;
    if (!final && s - lastSent < 15) return;
    lastSent = s; send('dwell', { dwell: s });
  }
  setInterval(function () { if (document.visibilityState === 'visible') dwell(false); }, 15000);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      if (visSince) { dwellAccum += (Date.now() - visSince) / 1000; visSince = null; }
      dwell(true);
    } else { visSince = Date.now(); }
  });
  window.addEventListener('pagehide', function () {
    if (visSince) { dwellAccum += (Date.now() - visSince) / 1000; visSince = null; }
    dwell(true);
  });
  /* calculator use: interaction + results visible */
  var lastCalc = 0;
  function maybeCalc() {
    var now = Date.now();
    if (now - lastCalc < 5000) return;
    var r = document.getElementById('results');
    var used = false;
    if (r) {
      var cs = window.getComputedStyle(r);
      if (r.classList.contains('show') || (cs.display !== 'none' && r.offsetParent !== null && r.textContent.trim().length > 0)) used = true;
    }
    if (used) { lastCalc = now; send('calc'); }
  }
  /* NN-AUDIT (Nov 15, 2026): only interactions INSIDE the calculator card can signal
     a calculation — print/share/save buttons (outside the card) no longer inflate uses. */
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('.nn-calc-card')) setTimeout(maybeCalc, 350);
  });
  document.addEventListener('change', function (e) {
    if (e.target && e.target.closest && !e.target.closest('.nn-calc-card')) return;
    setTimeout(maybeCalc, 350);
  });
  /* NN-MODAL: interstitial open/close events from nn-tools.js land on the same beacon */
  window.__nnTrack = send;
})();

/* PWA: register the service worker (installable app + offline shell). */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/sw.js').catch(function () {});
  });
}


/* UNIVERSAL SEARCH (2026-12-11) — one sticky search bar on every page of
   every fleet site, searching the whole 1,900+ tool catalogue through the
   Directory API's universal endpoint. Appended to track.js (the one script
   every page class loads). Skips embeds, iframes and the native app shell. */
(function(){
  if (window.__UNI_SEARCH__) return; window.__UNI_SEARCH__ = 1;
  try {
    if (window.self !== window.top) return;
    if (/[?&]embed=1(&|$)/.test(location.search)) return;
    if (document.documentElement.classList.contains('nn-embed')) return;
    if (window.__NATIVE_SHELL__ || /FleetShell\/[0-9]/.test(navigator.userAgent || '')) return;
  } catch (e) { return; }
  function init() {
    if (document.getElementById('uniSearch')) return;
    document.documentElement.classList.add('uni-on');
    var bar = document.createElement('div');
    bar.className = 'uni-search'; bar.id = 'uniSearch';
    bar.innerHTML = '<form class="uni-form" role="search" autocomplete="off">'
      + '<span class="uni-ico" aria-hidden="true">\uD83D\uDD0D</span>'
      + '<input class="uni-input" type="search" inputmode="search" placeholder="Search all calculators\u2026" aria-label="Search all calculators">'
      + '<div class="uni-results" hidden></div></form>';
    document.body.insertBefore(bar, document.body.firstChild);
    var input = bar.querySelector('.uni-input'),
        box = bar.querySelector('.uni-results'),
        form = bar.querySelector('.uni-form'),
        active = -1, links = [], timer = null, lastQ = '';
    var POPULAR = [['Mortgage Calculator', 'mortgage-calculator'], ['Tax Return Estimator', 'tax-return-estimator'],
      ['Percentage Calculator', 'percentage-calculator'], ['BMI Calculator', 'bmi-calculator'],
      ['Compound Interest Calculator', 'compound-interest-calculator'], ['Paycheck Calculator', 'paycheck-calculator']];
    function siteName(s) { return s.replace(/\.(website|org|net|site)$/, '').replace(/-/g, ' '); }
    function showPopular() {
      active = -1; links = [];
      box.innerHTML = '<div class="uni-pop-label">Popular right now</div>';
      POPULAR.forEach(function(p) {
        var a = document.createElement('a');
        a.href = 'https://' + location.hostname + '/tools/' + p[1] + '.html';
        a.innerHTML = '';
        a.appendChild(document.createTextNode(p[0]));
        var s = document.createElement('span'); s.textContent = 'Open the tool'; a.appendChild(s);
        box.appendChild(a); links.push(a);
      });
      box.hidden = false;
    }
    function render(tools, q) {
      active = -1; links = [];
      if (!tools.length) {
        box.innerHTML = '<div class="uni-none">No matches for \u201C' + q.replace(/</g, '') + '\u201D \u2014 try a shorter word.</div>';
        box.hidden = false; return;
      }
      box.innerHTML = '';
      tools.forEach(function(t) {
        var a = document.createElement('a');
        a.href = t.url;
        a.appendChild(document.createTextNode(t.name));
        var s = document.createElement('span');
        s.textContent = (t.description || '') + '  \u00B7  ' + siteName(t.site);
        a.appendChild(s);
        box.appendChild(a); links.push(a);
      });
      box.hidden = false;
    }
    function run() {
      var q = input.value.trim();
      lastQ = q;
      if (q.length < 2) { if (document.activeElement === input && q.length === 0) showPopular(); else { box.hidden = true; } return; }
      fetch('https://api.aisearcher.net/mc-dir-api/v1/all/search?q=' + encodeURIComponent(q))
        .then(function(r) { return r.json(); })
        .then(function(d) { if (input.value.trim() === lastQ) render(d.tools || [], q); })
        .catch(function() { box.hidden = true; });
    }
    input.addEventListener('input', function() { clearTimeout(timer); timer = setTimeout(run, 130); });
    input.addEventListener('focus', function() { if (!input.value.trim()) showPopular(); });
    input.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') { box.hidden = true; input.blur(); return; }
      if (box.hidden || !links.length) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(active + 1, links.length - 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); }
      else if (e.key === 'Escape') { box.hidden = true; input.blur(); return; }
      else return;
      links.forEach(function(a, j) { a.classList.toggle('is-active', j === active); });
    });
    form.addEventListener('submit', function(e) {
      e.preventDefault();
      var target = (active >= 0 && links[active]) ? links[active] : links[0];
      if (target) location.href = target.href;
    });
    document.addEventListener('click', function(e) { if (!bar.contains(e.target)) box.hidden = true; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
// ---- Footer feedback form (Monster Calculator fleet) v2 ----
// Classic FormSubmit endpoint via a hidden-iframe post: the route the
// fleet's contact pages prove daily. (The ajax endpoint returned success
// without delivering for this fleet on 2026-12-13; classic delivered.)
(function () {
  if (window.top !== window.self) return;
  if (/[?&]embed=1/.test(location.search)) return;
  if (document.documentElement.className.indexOf('nn-embed') >= 0) return;
  function init() {
    var footer = document.querySelector('footer.site-footer') || document.querySelector('footer');
    if (!footer || document.getElementById('fbWrap')) return;
    var css = '.fb-wrap{max-width:1100px;margin:14px auto 0;padding:14px 16px 4px;border-top:1px solid rgba(255,255,255,.18);text-align:left}'
      + '.fb-toggle{background:transparent;border:1px solid rgba(255,255,255,.35);color:inherit;font:inherit;font-size:.92rem;padding:9px 16px;border-radius:999px;cursor:pointer;min-height:44px}'
      + '.fb-form{margin-top:12px;display:grid;gap:10px;max-width:560px}'
      + '.fb-form[hidden]{display:none}'
      + '.fb-form label{font-size:.85rem;opacity:.85;display:grid;gap:5px}'
      + '.fb-form input,.fb-form textarea{font:inherit;font-size:16px;padding:10px 12px;border-radius:10px;border:1px solid rgba(128,128,128,.45);background:rgba(255,255,255,.94);color:#14201c;width:100%;box-sizing:border-box}'
      + '.fb-send{justify-self:start;background:var(--amber,#f5a623);color:#14201c;border:0;font:inherit;font-weight:700;padding:11px 22px;border-radius:999px;cursor:pointer;min-height:44px}'
      + '.fb-note{font-size:.9rem;margin:10px 0 4px}';
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var sink = document.createElement('iframe');
    sink.name = 'fbSink'; sink.style.display = 'none'; sink.setAttribute('aria-hidden', 'true');
    document.body.appendChild(sink);
    var wrap = document.createElement('div');
    wrap.className = 'fb-wrap'; wrap.id = 'fbWrap';
    wrap.innerHTML = '<button type="button" class="fb-toggle" aria-expanded="false">💬 Send feedback</button>'
      + '<form class="fb-form" method="POST" action="https://formsubmit.co/autoboostteam@gmail.com" target="fbSink" hidden>'
      + '<input type="hidden" name="_subject" value="">'
      + '<input type="hidden" name="_template" value="table">'
      + '<input type="hidden" name="_captcha" value="false">'
      + '<input type="hidden" name="_next" value="">'
      + '<input type="hidden" name="page" value="">'
      + '<label>Your email (optional)<input type="email" name="email" autocomplete="email" placeholder="you@example.com"></label>'
      + '<label>Feedback<textarea name="message" rows="4" required placeholder="Tell us what worked, what broke, or what you wish this site did…"></textarea></label>'
      + '<button type="submit" class="fb-send">Send feedback</button></form>'
      + '<p class="fb-note" hidden></p>';
    footer.appendChild(wrap);
    var form = wrap.querySelector('.fb-form');
    form.querySelector('[name="_subject"]').value = '[Feedback] ' + location.hostname;
    form.querySelector('[name="_next"]').value = location.origin + '/robots.txt';
    form.querySelector('[name="page"]').value = location.href;
    var note = wrap.querySelector('.fb-note');
    var btn = wrap.querySelector('.fb-toggle');
    btn.addEventListener('click', function () {
      var open = form.hidden;
      form.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
      if (open) { var t = form.querySelector('textarea'); if (t) t.focus(); }
    });
    var sentAt = 0;
    form.addEventListener('submit', function () {
      sentAt = Date.now();
      var send = form.querySelector('.fb-send');
      send.disabled = true; send.textContent = 'Sending…';
      setTimeout(function () {
        if (sentAt && !form.hidden) {
          note.hidden = false;
          note.textContent = 'That did not go through — please email autoboostteam@gmail.com instead.';
          send.disabled = false; send.textContent = 'Send feedback';
        }
      }, 15000);
    });
    sink.addEventListener('load', function () {
      if (!sentAt || Date.now() - sentAt < 800) return;
      sentAt = 0;
      form.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      note.hidden = false;
      note.textContent = 'Thanks — your feedback was sent. We read every note.';
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();

/* EMBED-CTA (Dec 16): on owned tool pages, offer the free embed. */
(function () {
  try {
    var m = location.pathname.match(/\/tools\/([a-z0-9\-]+)\.html$/);
    if (!m) return;
    var OWNED = ["adsense-calculator", "affiliate-earnings-calculator", "amortization-calculator", "apr-calculator", "capital-gains-tax-calculator", "cpc-calculator", "cpm-calculator", "income-tax-calculator", "lease-break-calculator", "self-employment-tax-calculator", "tax-return-estimator"];
    if (OWNED.indexOf(m[1]) === -1) return;
    if (document.querySelector('.nn-embed-cta')) return;
    var main = document.querySelector('main') || document.body;
    var div = document.createElement('div');
    div.className = 'card nn-embed-cta';
    div.innerHTML = '<h2>Put this calculator on your own site</h2>' +
      '<p>Free to embed — your visitors calculate without leaving your page. ' +
      'Pick the size, copy one snippet, done.</p>' +
      '<p><a class="btn" href="../embed.html#' + m[1] + '">Get this calculator for your site &rarr;</a></p>';
    var faq = main.querySelector('.card.faq');
    if (faq) main.insertBefore(div, faq); else main.appendChild(div);
  } catch (e) { /* never break the page */ }
})();
