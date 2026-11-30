/* Loan Math — Adsterra banner loader: serialized seat queue +
   non-destructive fill watchdog (NN-ADS-V2 standard). Adsterra website
   registration for loanmath.website is LIVE (website ID 6188152) — real keys wired
   Nov 9, 2026, impressions recording; the zero-key guard in loadBanner is
   legacy.  AdSense loader is live on every page. */
/* NN-ADS-V2: seats load one at a time (queue) so concurrent invokes cannot race on the shared atOptions global;
   the house fallback waits ~30s and never wipes a seat — a MutationObserver lets a late real iframe replace the promo. */
(function () {
  /* FLEET-SHELL-CONTRACT (2026-11-29, SITE-CONTRACT.md §2-§3): inside the
     native Fleet Shell, web ad tags NEVER load — native AdMob is the only ad
     stack. Detection = the contract signals (__NATIVE_SHELL__, the ShellAds
     Capacitor plugin, the FleetShell UA token) plus the legacy Nov-10
     Capacitor signal. In-shell: collapse every seat, define no loader, and
     forward genuine calculation breaks to the native interstitial bridge,
     fire-and-forget. In a browser this block is inert. */
  (function (g) {
    if (g.FleetShell) return;
    function plugin() { var c = g.Capacitor; return (c && c.Plugins && c.Plugins.ShellAds) ? c.Plugins.ShellAds : null; }
    function isShell() { return g.__NATIVE_SHELL__ === true || plugin() !== null || /FleetShell\/[0-9]/.test(g.navigator.userAgent || ''); }
    g.FleetShell = {
      version: '1.0.0', isShell: isShell,
      requestInterstitial: function (reason) {
        if (!isShell() || !plugin()) return Promise.resolve({ shown: false, reason: 'NOT_IN_SHELL' });
        var exp = g.__SHELL__ && g.__SHELL__.siteOrigin;
        if (exp && g.location && g.location.origin !== exp) return Promise.resolve({ shown: false, reason: 'ORIGIN_DENIED' });
        return plugin().requestInterstitial({ reason: String(reason || '') }).then(function (r) { return { shown: !!(r && r.shown), reason: (r && r.reason) || 'NOT_READY' }; }).catch(function () { return { shown: false, reason: 'NOT_READY' }; });
      },
      getShellInfo: function () { if (!plugin()) return Promise.resolve({ nativeShell: isShell(), appId: null, shellVersion: null }); return plugin().getShellInfo().catch(function () { return { nativeShell: isShell(), appId: null, shellVersion: null }; }); }
    };
  })(window);
  var FLEET_IN_SHELL = false;
  try { FLEET_IN_SHELL = window.FleetShell.isShell() || !!window.Capacitor; } catch (e) { FLEET_IN_SHELL = false; }
  if (FLEET_IN_SHELL) {
    window.__nnShell = true;
    try {
      document.documentElement.classList.add('fleet-shell');
      document.documentElement.classList.add('nn-shell');
      var st = document.createElement('style');
      st.textContent = 'html.fleet-shell .nn-ad,html.fleet-shell .nn-house,html.fleet-shell .nn-modal-overlay{display:none!important}';
      (document.head || document.documentElement).appendChild(st);
      document.addEventListener('nn:calculated', function () { try { window.FleetShell.requestInterstitial('after-calculation'); } catch (e) {} });
    } catch (e) {}
    return; /* FLEET-SHELL-GATE: all web ad layers stay OFF in the shell */
  }
  if (/[?&]embed=1(&|$)/.test(window.location.search)) return; /* NN-EMBED: ads off inside embeds */
  /* NN-MODAL-V2: every seat load — page queue and modal alike — goes through
     ONE serialized lock, so two invokes can never race on the atOptions
     global. The modal seat loads with priority (front of the pending queue)
     because it is the highest-value seat on the page; page seats still load
     in order behind it, none are dropped. */
  var nnLockBusy = false, nnPending = [];
  function nnEnqueue(el, done, priority) {
    var job = { el: el, done: done || function () {} };
    if (nnLockBusy) { if (priority) nnPending.unshift(job); else nnPending.push(job); return; }
    nnLockBusy = true; nnRunJob(job);
  }
  function nnRunJob(job) {
    primeChain(job.el, function () {
      job.done();
      var nxt = nnPending.shift();
      if (nxt) nnRunJob(nxt); else nnLockBusy = false;
    });
  }
  window.__nnLoadSeat = function (el, done) { el.setAttribute('data-prime-slot', PRIME_SLOT_MODAL); nnEnsureWatch(el); nnEnqueue(el, done, false); }; /* NN-PRIME-CHAIN: fresh single-seat loads are the modal seat — interstitial unit */ /* NN-MODAL: fresh single-seat loads (result interstitial) reuse this loader */
  window.__nnLoadSeatPriority = function (el, done) { el.setAttribute('data-prime-slot', PRIME_SLOT_MODAL); nnEnsureWatch(el); nnEnqueue(el, done, true); }; /* NN-PRIME-CHAIN: modal seat — interstitial unit */
  var HOST = 'https://bauval.org/22/';
  var SEAT_SETTLE_MS = 15000; /* per-seat wait for an iframe before the queue starts the next seat */
  var WATCHDOG_MS = 30000;    /* house promo only if the seat still has no iframe by now */
  var OBSERVE_MS = 60000;     /* keep watching for a late fill until now */

  function houseHTML() {
    var deep = /\/(tools|guides)\//.test(location.pathname);
    return '<a class="nn-house" href="' + (deep ? '../' : '') + 'calculators.html">' +
      '<strong>Loan Math — how lenders actually compute it</strong><span>Amortization, interest &amp; APR mechanics, explained. No signup, ever →</span></a>';
  }

  /* NN-MODAL-FIX (Nov 14, 2026): start a seat's house-floor watchdog NOW, at
     enqueue time, not when its serialized queue job finally runs. Page seats
     queued ahead of the modal can hold the lock ~18s (3s prime + 15s settle),
     so a watchdog started at job-run painted the modal's floor at ~24s —
     after the modal's 20s auto-dismiss. The modal seat's 6s watchdog must
     tick from modal-open. primeChain/loadBanner never double-watch. */
  function nnEnsureWatch(el) { if (!el.getAttribute('data-watching')) { el.setAttribute('data-watching', '1'); watchSeat(el, Date.now()); } }

  function watchSeat(el, startedAt) {
    /* per-seat override (the modal seat uses ~6s so its fallback paints inside the modal's lifetime) */
    var wd = parseInt(el.getAttribute('data-watchdog'), 10);
    var watchdogMs = wd > 0 ? wd : WATCHDOG_MS;
    /* a real iframe always wins over the house promo, whenever it arrives */
    function promote() {
      var house = el.querySelector('.nn-house');
      if (house && el.querySelector('iframe')) {
        house.parentNode.removeChild(house);
        el.removeAttribute('data-house');
      }
    }
    var obs = null;
    if (window.MutationObserver) {
      obs = new MutationObserver(promote);
      obs.observe(el, { childList: true, subtree: true });
    }
    var iv = setInterval(function () {
      promote();
      if (Date.now() - startedAt > OBSERVE_MS) {
        if (obs) obs.disconnect();
        clearInterval(iv);
      }
    }, 1000);
    setTimeout(function () {
      /* non-destructive: append the promo alongside the (unfilled) seat scripts, never innerHTML-wipe */
      if (!el.querySelector('iframe') && !el.querySelector('.nn-house')) {
        var wrap = document.createElement('div');
        wrap.innerHTML = houseHTML();
        el.appendChild(wrap.firstChild);
        el.setAttribute('data-house', '1');
      }
    }, Math.max(0, startedAt + watchdogMs - Date.now()));
  }


  /* NN-PRIME-CHAIN (Nov 12, 2026 — AdSense-prime law): every impression seat
     on this site is AdSense-FIRST by construction, Adsterra strictly backfill,
     house floor last. Per seat: (1) the watchdog starts first, so the house
     floor timing is IDENTICAL to the pre-chain loader and a filled AdSense
     iframe displaces the floor promo via the existing promote(); (2) the
     seat's AdSense unit is inserted in normal flow inside the seat (never a
     fixed-height stage) and pushed ONCE — pushes ride the same serialized
     queue as every other load, so seats never race; (3) a ~3s watchdog (the
     Nov 9 hero-chain pattern, generalized) checks the fill: a filled unit is
     TERMINAL — Adsterra never loads into the seat; (4) unfilled at the
     watchdog — including today's pre-approval reality, where the sites are
     still "Getting ready" and AdSense serves nothing — the unit is removed
     (a late fill can never displace the backfill) and the seat runs the
     EXISTING Adsterra path below, unchanged. */
  var PRIME_CLIENT = 'ca-pub-8058544460943611';
  var PRIME_SLOT_CONTENT = '9510565953'; /* AdSense in-content unit, account-level (Display, Responsive) — page seats */
  var PRIME_SLOT_MODAL = '6485781513';   /* AdSense interstitial unit, account-level (Display, Responsive) — the NN-MODAL seat */
  var PRIME_WATCHDOG_MS = 3000;          /* AdSense fill check before the Adsterra backfill */

  function primeFilled(ins) {
    if (!ins) return false;
    if (ins.getAttribute && ins.getAttribute('data-ad-status') === 'filled') return true;
    var f = ins.querySelector ? ins.querySelector('iframe') : null;
    return !!(f && (f.offsetHeight > 0 || f.clientHeight > 0));
  }

  function primeChain(el, done) {
    var startedAt = Date.now();
    if (!el.getAttribute('data-watching')) { el.setAttribute('data-watching', '1'); watchSeat(el, startedAt); } /* floor + promote machinery from t=0 — NN-MODAL-FIX (Nov 14, 2026): a seat whose watchdog was pre-started at enqueue (the modal seat) keeps its original t=0; restarting it here would push its house floor past the modal's 20s lifetime (the Nov 11-13 blank-modal defect) */
    var ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.setAttribute('style', 'display:block');
    ins.setAttribute('data-ad-client', PRIME_CLIENT);
    ins.setAttribute('data-ad-slot', el.getAttribute('data-prime-slot') || PRIME_SLOT_CONTENT);
    ins.setAttribute('data-ad-format', 'auto');
    ins.setAttribute('data-full-width-responsive', 'true');
    el.appendChild(ins);
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
    var settled = false;
    function resolveAdsense() {
      settled = true;
      el.setAttribute('data-prime-resolved', 'adsense');
      clearInterval(iv);
      done(); /* a filled AdSense unit is terminal: no Adsterra invoke, ever */
    }
    var iv = setInterval(function () {
      if (!settled && primeFilled(ins)) resolveAdsense();
    }, 250);
    setTimeout(function () {
      if (settled) return;
      if (primeFilled(ins)) { resolveAdsense(); return; }
      settled = true;
      clearInterval(iv);
      try { if (ins.parentNode) ins.parentNode.removeChild(ins); } catch (e) {}
      el.setAttribute('data-prime-resolved', 'backfill');
      loadBanner(el, done); /* the existing Adsterra path, unchanged — house floor last */
    }, PRIME_WATCHDOG_MS);
  }

  function loadBanner(el, done) {
    var key = el.getAttribute('data-key');
    var w = parseInt(el.getAttribute('data-w'), 10), h = parseInt(el.getAttribute('data-h'), 10);
    /* NN-HOUSE-PRELOAD: zero-key (dormant) seats can never fill — the house
       promo is preloaded in the markup; make sure it is present and SKIP
       the pointless network invoke entirely (no 15s settle burn, no
       30s blank window). */
    if (key) { /* NN-ADSENSE-PRIORITY (2026-11-27): widened from the zero-key dormant guard — Adsterra disabled fleet-wide (account suspended 2026-11-24); every seat takes the dormant path (house promo, no network invoke). AdSense prime chain above is untouched and still runs first. Restore the /^0+$/ test to re-enable. */
      if (!el.querySelector('.nn-house')) {
        var zw = document.createElement('div');
        zw.innerHTML = houseHTML();
        el.appendChild(zw.firstChild);
      }
      el.setAttribute('data-house', '1');
      done(); return;
    }
    if (!key || !w || !h || el.getAttribute('data-loaded')) { if (!el.getAttribute('data-watching')) { el.setAttribute('data-watching', '1'); watchSeat(el, Date.now()); } done(); return; } /* NN-PRIME-CHAIN: watchdog may already run */ /* NN-KEYLESS-WATCHDOG: a keyless seat still gets the house fallback — never a blank seat */
    el.setAttribute('data-loaded', '1');
    var startedAt = Date.now();
    window.atOptions = { key: key, format: 'iframe', height: h, width: w, params: {} }; /* NN-AUDIT (Nov 15, 2026): object assignment instead of a string-built script — the invoke reads the same global; no interpolation into code */
    var s2 = document.createElement('script');
    s2.src = HOST + key; s2.async = false;
    el.appendChild(s2);
    if (!el.getAttribute('data-watching')) { el.setAttribute('data-watching', '1'); watchSeat(el, startedAt); } /* NN-PRIME-CHAIN: primeChain pre-started this seat's watchdog — never double-watch */
    /* settle: iframe present or per-seat timeout — then the queue starts the next seat */
    var iv = setInterval(function () {
      if (el.querySelector('iframe') || Date.now() - startedAt > SEAT_SETTLE_MS) {
        clearInterval(iv);
        done();
      }
    }, 400);
  }

  function pick(el) {
    var wide = (window.innerWidth || 1024) >= 760;
    var key = wide ? el.getAttribute('data-k728') : el.getAttribute('data-k320');
    var w = wide ? '728' : '320', h = wide ? '90' : '50';
    /* NN-TRAILING-SEAT (Nov 10, 2026): footer-position seats carry the
       data-k300/data-k320 pair instead of data-k728 — wide screens resolve
       the site's 300x250, phones keep the 320x50. Before this, the
       homepage trailing seat had no key attributes at all and could only
       ever paint the house promo. */
    if (!key && wide) { key = el.getAttribute('data-k300'); if (key) { w = '300'; h = '250'; } }
    if (key) { el.setAttribute('data-key', key); el.setAttribute('data-w', w); el.setAttribute('data-h', h); }
  }


  function init() {
    var slots = document.querySelectorAll('.nn-ad');
    for (var i = 0; i < slots.length; i++) {
      if (slots[i].hasAttribute('data-k728') || slots[i].hasAttribute('data-k300')) pick(slots[i]);
      nnEnsureWatch(slots[i]); /* NN-FLOOR-UNIFORM (Nov 19, 2026): every page seat's house-floor watchdog starts at init, not when its serialized queue job finally runs — under blocked/silent networks (adblockers) each queued seat burned a 3s prime + 15s settle, so the last seat's floor could land ~66s after load while the first seat's landed at ~30s. The modal's NN-MODAL-FIX pattern, generalized: the floor deadline is now uniform (30s from load) for every seat; primeChain/loadBanner already respect a pre-started watch. */
      nnEnqueue(slots[i], null, false); /* serialized by the shared lock, in DOM order */
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
