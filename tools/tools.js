/* Shared chrome for Temple Tools pages. The native pointer stays visible; a gold
   dot follows it as decoration. A short trail and one light click burst are drawn
   on a single canvas (created on first use) whose rAF loop stops as soon as there
   is nothing left to draw. Trail and burst are off under reduced motion and on
   touch / no-hover devices, and skipped for keyboard-activated clicks. */
(function(){
  const c = document.getElementById('cursor');
  if(!c) return;
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  const rm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fxOn = () => fine.matches && !rm.matches;
  const COLORS = ['184,147,58','212,180,88','255,215,80','201,168,76'];
  const trail = [], sparks = [];
  let cv = null, ctx = null, raf = 0, t = 0, lastPointer = 'mouse';

  function size(){ cv.width = window.innerWidth; cv.height = window.innerHeight; }
  function ensureCanvas(){
    if(cv) return;
    cv = document.createElement('canvas');
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:99998';
    document.body.appendChild(cv);
    ctx = cv.getContext('2d');
    size();
    window.addEventListener('resize', size, { passive: true });
  }
  function draw(){
    raf = 0;
    const now = performance.now();
    ctx.clearRect(0, 0, cv.width, cv.height);
    for(let i = trail.length - 1; i >= 0; i--){
      const d = trail[i], p = (now - d.t) / 550;   // rises 22px, shrinks, fades
      if(p >= 1){ trail.splice(i, 1); continue; }
      ctx.beginPath();
      ctx.arc(d.x, d.y - 22 * p, 2.5 * (1 - 0.9 * p), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(184,147,58,' + (0.52 * (1 - p)) + ')';
      ctx.fill();
    }
    for(let i = sparks.length - 1; i >= 0; i--){
      const s = sparks[i], p = (now - s.t) / s.dur; // flies out, falls, fades
      if(p >= 1){ sparks.splice(i, 1); continue; }
      ctx.beginPath();
      ctx.arc(s.x + s.vx * p, s.y + s.vy * p + 120 * p * p, s.size * (1 - p * 0.5) / 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + s.c + ',' + (0.95 * (1 - p)) + ')';
      ctx.fill();
    }
    if(trail.length || sparks.length) raf = requestAnimationFrame(draw);
  }
  function kick(){ if(!raf) raf = requestAnimationFrame(draw); }

  document.addEventListener('pointerdown', e => { lastPointer = e.pointerType; }, { passive: true });
  document.addEventListener('mousemove', e => {
    if(!fine.matches) return;
    c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px';
    const now = performance.now();
    if(fxOn() && now - t > 40){
      t = now; ensureCanvas();
      trail.push({ x: e.clientX, y: e.clientY, t: now });
      kick();
    }
  }, { passive: true });
  document.addEventListener('click', e => {
    if(!fxOn() || e.detail === 0 || lastPointer === 'touch') return;
    ensureCanvas();
    const now = performance.now(), N = 12;
    for(let i = 0; i < N; i++){
      const angle = (i / N) * Math.PI * 2 + (Math.random() - 0.5) * 0.8;
      const speed = 50 + Math.random() * 80;
      sparks.push({ x: e.clientX, y: e.clientY, t: now,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        size: 2 + Math.random() * 4, dur: 500 + Math.random() * 300,
        c: COLORS[Math.floor(Math.random() * COLORS.length)] });
    }
    kick();
  });
  document.addEventListener('mouseleave', () => c.style.opacity = '0');
  document.addEventListener('mouseenter', () => c.style.opacity = '1');
  document.querySelectorAll('a,button,[role="button"]').forEach(el => {
    el.addEventListener('mouseenter', () => document.body.classList.add('cursor-hover'));
    el.addEventListener('mouseleave', () => document.body.classList.remove('cursor-hover'));
  });
})();
