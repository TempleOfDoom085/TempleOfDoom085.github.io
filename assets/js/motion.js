/* Motion: one shared requestAnimationFrame scheduler for decorative animation.
 *
 *   var h = Motion.loop(function (ts, dt) { ... }, { el: canvas, name: 'aurora', fps: 30, still: true });
 *
 * A registered loop only runs while
 *   - the tab is visible (visibilitychange),
 *   - its element (opts.el, optional) is on screen (one shared IntersectionObserver),
 *   - the user has not asked for reduced motion (live: matchMedia change), and
 *   - it is started (h.start() / h.stop(); loops start running unless opts.paused).
 * One rAF drives every loop and stops itself when nothing needs a frame.
 *
 * Options:  el     element whose visibility gates the loop (omit for fixed overlays)
 *           name   label, listed in Motion.loops for debugging
 *           fps    frame-rate cap (omit for display rate)
 *           still  what to show when reduced motion is on: true = call fn once
 *                  (one static frame), a function = call that once, omitted = nothing
 *           paused start stopped; call h.start() when there is something to animate
 * Handle:   start(), stop(), frame() (draw once on the next frame, e.g. after a
 *           resize cleared the canvas), running (started), active (actually ticking),
 *           onScreen.
 * Also:     Motion.reduced (live flag), Motion.onChange(fn) (fn(reduced) on change),
 *           Motion.pauseOffscreenCSS() (pause infinite CSS animations while their
 *           element is off screen; call after load).
 * No dependencies. */
(function () {
  'use strict';
  if (window.Motion) return;

  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = !!(mq && mq.matches);
  var loops = [];
  var listeners = [];
  var rafId = 0;
  var timer = 0;
  var io = null;

  function shouldRun(l) {
    return l.running && !reduced && !document.hidden && l.onScreen;
  }

  function call(l, f, ts) {
    var dt = l.last ? Math.min(ts - l.last, 100) : 16.67;
    l.last = ts;
    try { f(ts, dt); }
    catch (e) {
      // A broken effect must not take the other loops down with it.
      l.running = false;
      setTimeout(function () { throw e; });
    }
  }

  function tick(ts) {
    rafId = 0;
    var again = false;
    var wait = Infinity; // ms until some running loop is next due
    for (var i = 0; i < loops.length; i++) {
      var l = loops[i];
      if (l.pending) {
        var p = l.pending; l.pending = null;
        if (p === 'still') {
          if (typeof l.still === 'function') call(l, l.still, ts);
          else if (l.still) call(l, l.fn, ts);
        } else {
          call(l, l.fn, ts);
        }
        l.last = 0;
        continue;
      }
      if (!shouldRun(l)) { l.active = false; l.last = 0; continue; }
      again = true;
      // (half-frame tolerance so a 20fps loop lands on every 3rd 60Hz frame)
      if (l.interval && l.last && ts - l.last < l.interval - 8) {
        wait = Math.min(wait, l.interval - (ts - l.last));
        continue;
      }
      l.active = true;
      call(l, l.fn, ts);
      wait = Math.min(wait, l.interval || 0);
    }
    if (!again) return;
    // Only frame-capped loops left and none due for a while: sleep on a timer
    // instead of asking for (and making the browser produce) every frame.
    if (wait > 20) timer = setTimeout(function () { timer = 0; rafId = requestAnimationFrame(tick); }, wait - 10);
    else rafId = requestAnimationFrame(tick);
  }

  function wake() {
    if (rafId) return;
    if (timer) { clearTimeout(timer); timer = 0; }
    for (var i = 0; i < loops.length; i++) {
      if (loops[i].pending || shouldRun(loops[i])) { rafId = requestAnimationFrame(tick); return; }
    }
  }

  function observe(l) {
    if (!l.el) return;
    if (!('IntersectionObserver' in window)) return;
    if (!io) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          for (var i = 0; i < loops.length; i++) {
            if (loops[i].el === e.target) loops[i].onScreen = e.isIntersecting;
          }
        });
        wake();
      });
    }
    l.onScreen = false; // until the observer's first report (delivered right away)
    io.observe(l.el);
  }

  function loop(fn, opts) {
    opts = opts || {};
    var l = {
      fn: fn,
      el: opts.el || null,
      name: opts.name || 'loop' + loops.length,
      interval: opts.fps ? 1000 / opts.fps : 0,
      still: opts.still,
      running: !opts.paused,
      active: false,
      onScreen: true,
      pending: null,
      last: 0
    };
    loops.push(l);
    observe(l);
    if (reduced && l.running) l.pending = 'still';
    wake();
    var handle = {
      start: function () {
        if (l.running) return;
        l.running = true;
        if (reduced) l.pending = 'still';
        wake();
      },
      stop: function () { l.running = false; },
      frame: function () { l.pending = l.pending || (reduced ? 'still' : 'frame'); wake(); },
      get running() { return l.running; },
      get active() { return l.active && shouldRun(l); },
      get onScreen() { return l.onScreen; }
    };
    return handle;
  }

  function setReduced(v) {
    if (v === reduced) return;
    reduced = v;
    loops.forEach(function (l) { if (reduced && l.running) l.pending = 'still'; });
    listeners.forEach(function (f) { try { f(reduced); } catch (e) { setTimeout(function () { throw e; }); } });
    wake();
  }

  /* Pause infinite CSS animations while their element is off screen (they still
     cost style/paint work every frame otherwise). Call once after load. */
  var cssIo = null;
  function pauseOffscreenCSS() {
    if (!document.getAnimations || !('IntersectionObserver' in window)) return;
    if (!cssIo) {
      var st = document.createElement('style');
      st.textContent = '.motion-offscreen,.motion-offscreen::before,.motion-offscreen::after{animation-play-state:paused!important}';
      document.head.appendChild(st);
      cssIo = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { e.target.classList.toggle('motion-offscreen', !e.isIntersecting); });
      }, { rootMargin: '100px' });
    }
    document.getAnimations().forEach(function (a) {
      var t = a.effect && a.effect.target;
      if (t && a.animationName && a.effect.getTiming().iterations === Infinity) cssIo.observe(t);
    });
  }

  if (mq) {
    var onMq = function (e) { setReduced(e.matches); };
    if (mq.addEventListener) mq.addEventListener('change', onMq);
    else if (mq.addListener) mq.addListener(onMq);
  }
  document.addEventListener('visibilitychange', wake);

  window.Motion = {
    loop: loop,
    get reduced() { return reduced; },
    onChange: function (f) { listeners.push(f); },
    pauseOffscreenCSS: pauseOffscreenCSS,
    get loops() {
      return loops.map(function (l) {
        return { name: l.name, running: l.running, active: l.active && shouldRun(l), onScreen: l.onScreen };
      });
    }
  };
})();
