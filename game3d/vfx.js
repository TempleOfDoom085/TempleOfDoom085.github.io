/* Knights Templar 3D — spell and explosion effects (v20).

   Explosions: a boiling fireball (a sphere displaced and coloured by moving
   noise), a flash of real light borrowed from the engine's light pool, embers,
   smoke, a ground shockwave and a scorch mark. Spells: the Necromancer and the
   Drowned Wraith throw a bolt that crosses the room and lands with the blow. */
(function () {
  'use strict';
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  function init() {
  const G3D = window.G3D;
  if (!G3D || !G3D.engine || !G3D.engine.active || !G3D.engine.ctx) return;
  const E = G3D.engine, C = E.ctx, calm = C.reducedMotion;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // ── Fireball ──────────────────────────────────────────────────────────────
  const ballGeo = new THREE.IcosahedronGeometry(1, 24); ballGeo.userData.shared = true;
  const NOISE = `
    float h3(vec3 p){ p = fract(p * 0.3183 + vec3(0.1, 0.17, 0.13)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
    float fbm3(vec3 p){ return n3(p) * 0.55 + n3(p * 2.1 + 3.7) * 0.3 + n3(p * 4.3 + 9.1) * 0.15; }`;
  const makeBall = seed => new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, seed: { value: seed } },
    vertexShader: NOISE + `uniform float t, seed; varying float vN; varying vec3 vP;
      void main(){ vec3 p = position; vN = fbm3(p * 1.9 + vec3(seed, seed - t * 2.2, seed)); vP = p;
        p *= 0.72 + vN * 0.75; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: NOISE + `uniform float t, seed; varying float vN; varying vec3 vP;
      void main(){
        float n = fbm3(vP * 3.4 + vec3(seed, seed - t * 3.0, seed)) * 0.6 + vN * 0.55;
        float burn = smoothstep(0.1, 1.0, t);                  // eats holes in the ball as it cools
        if (n < burn * 0.95) discard;
        float heat = clamp((n - burn) * 2.2 + (1.0 - t) * 0.5, 0.0, 1.4);
        vec3 c = mix(vec3(0.05, 0.03, 0.03), vec3(0.7, 0.1, 0.01), smoothstep(0.1, 0.5, heat));
        c = mix(c, vec3(1.15, 0.3, 0.03), smoothstep(0.45, 0.85, heat));
        c = mix(c, vec3(1.9, 1.0, 0.25), smoothstep(1.0, 1.4, heat));
        gl_FragColor = vec4(c, 1.0);
      }`,
    side: THREE.DoubleSide,
  });

  // ── Scorch marks ──────────────────────────────────────────────────────────
  let scorchTex = null; const scorches = [];
  function scorch(pos, size) {
    if (!scorchTex) {
      const S = 128, c = G3D.canvas(S), x = c.getContext('2d'), im = x.createImageData(S, S);
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
        const dx = i / S - 0.5, dy = j / S - 0.5, r = Math.hypot(dx, dy) * 2, a = Math.atan2(dy, dx);
        const n = G3D.fbm(i / 14, j / 14, 4, 4, 5), ray = 0.12 * Math.sin(a * 11 + n * 7);
        const k = (j * S + i) * 4, v = Math.max(0, Math.min(1, (1 - r + ray * (1 - r)) * 2.1 - n * 0.75));
        im.data[k] = 10; im.data[k + 1] = 7; im.data[k + 2] = 5; im.data[k + 3] = v * 225;
      }
      x.putImageData(im, 0, 0); scorchTex = G3D.markShared(new THREE.CanvasTexture(c));
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.rotation.set(-Math.PI / 2, 0, Math.random() * 6.28); m.position.set(pos.x, pos.y + 0.012, pos.z); m.renderOrder = 1; m.userData.noCollide = true;
    C.room.group.add(m); scorches.push(m);
    if (scorches.length > 8) { const o = scorches.shift(); if (o.parent) o.parent.remove(o); o.geometry.dispose(); o.material.dispose(); }
  }

  // ── Borrowed light: adding a light would recompile every shader in the room ─
  const flashAt = new THREE.Object3D(); let flash = null;
  function light(pos, color, power, dist, dur) {
    const pool = E.internals().pool; if (flash) giveBack();
    const p = pool[pool.length - 1]; if (!p) return;
    flashAt.position.copy(pos); flashAt.updateMatrixWorld(true);
    flash = { p, t: 0, dur, power, was: { anchor: p.anchor, base: p.base, flicker: p.flicker, color: p.light.color.clone(), distance: p.light.distance } };
    p.anchor = flashAt; p.base = power; p.flicker = 0; p.light.color.set(color); p.light.distance = dist;
  }
  function giveBack() {
    const { p, was } = flash; flash = null;
    if (p.anchor !== flashAt) return;   // the engine has already reassigned it
    p.anchor = was.anchor; p.base = was.base; p.flicker = was.flicker; p.light.color.copy(was.color); p.light.distance = was.distance;
    if (!was.anchor) p.light.intensity = 0;
  }

  const balls = [];
  function explosion(pos, size) {
    const floor = V(pos.x, C.knight ? C.knight.home.y : 0, pos.z);
    const m = new THREE.Mesh(ballGeo, makeBall(Math.random() * 40)); m.position.copy(pos).setY(Math.max(pos.y, floor.y + 0.35)); m.scale.setScalar(0.1); m.frustumCulled = false;
    m.userData.noCollide = true; C.scene.add(m); balls.push({ m, t: 0, dur: 0.85, size });
    light(m.position.clone().setY(floor.y + 1.1), '#ff8a3a', 3.2, 9, 0.7);
    C.post.flash = Math.max(C.post.flash, calm ? 0.15 : 0.3); C.post.flashCol.set('#ff9a40');
    E.burst('ember', m.position, 60, '#ff7a20', 6.5); E.burst('spark', m.position, 24, '#ffc070', 8); E.burst('smoke', m.position, 26, '#4a4038', 2.2);
    if (G3D.juice) G3D.juice.shockwave(floor.clone().setY(floor.y + 0.06), '#ffb060', 4 * size);
    scorch(floor, 2.6 * size);
  }

  // ── Spell bolts ───────────────────────────────────────────────────────────
  const CAST = { necromancer: ['#4dff5a', 1.9], wraith: ['#7ad8e8', 1.45] };
  const boltGeo = new THREE.SphereGeometry(0.09, 16, 12); boltGeo.userData.shared = true;
  let bolt = null, seen = null;
  function dropBolt() { if (!bolt) return; C.scene.remove(bolt.g); bolt.g.traverse(o => { if (o.material) o.material.dispose(); }); bolt = null; }
  function watchCaster(dt) {
    const e = C.enemy, a = e && e.anim, c = e && CAST[e.kind];
    if (c && a && a.name === 'attack' && a !== seen && !calm) {
      const u = a.t / a.dur;
      if (u > 0.3) {
        seen = a; dropBolt();
        const g = new THREE.Group(), from = V();
        (e.R.gripR || e.R.root).getWorldPosition(from); from.y = Math.max(from.y, e.home.y + c[1]);
        g.add(new THREE.Mesh(boltGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0]).multiplyScalar(3.2), toneMapped: false })));
        g.add(G3D.glow(c[0], 1.1, 0.7)); g.position.copy(from); C.scene.add(g);
        // Land exactly with the blow (engine.js fires the hit at 0.5 of the swing).
        bolt = { g, from, t: 0, dur: Math.max(0.09, (0.5 - u) * a.dur), color: c[0], bend: (Math.random() - 0.5) * 0.9 };
      }
    }
    if (!bolt) return;
    bolt.t += dt; const u = Math.min(1, bolt.t / bolt.dur), to = C.knight.R.root.position.clone(); to.y += 1.25;
    const p = bolt.g.position.lerpVectors(bolt.from, to, u * u * (2 - u) );
    p.y += Math.sin(u * Math.PI) * 0.25; p.x += Math.sin(u * Math.PI) * bolt.bend * 0.4;
    E.burst('holy', p, 5, bolt.color, 0.5);
    if (u >= 1) { E.burst('holy', p, 60, bolt.color, 4); if (G3D.juice) G3D.juice.shockwave(p.clone(), bolt.color, 1.5, true); dropBolt(); }
  }

  function frame(dt) {
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i]; b.t += dt; const u = b.t / b.dur;
      if (u >= 1) { C.scene.remove(b.m); b.m.material.dispose(); balls.splice(i, 1); continue; }
      b.m.material.uniforms.t.value = u; b.m.scale.setScalar(b.size * 1.35 * (1 - Math.pow(1 - u, 4))); b.m.position.y += dt * 0.9;
    }
    if (flash) { flash.t += dt; const u = flash.t / flash.dur; if (u >= 1) giveBack(); else if (flash.p.anchor === flashAt) flash.p.base = flash.power * Math.pow(1 - u, 1.6); else flash = null; }
    watchCaster(dt);
  }
  const prevFrame = E.onFrame, prevRoom = E.onRoom;
  E.onFrame = function (dt) { if (prevFrame) prevFrame(dt); frame(dt); };
  E.onRoom = function (id, spec) { if (prevRoom) prevRoom(id, spec); dropBolt(); balls.forEach(b => { C.scene.remove(b.m); b.m.material.dispose(); }); balls.length = 0; if (flash) giveBack(); };
  G3D.vfx = { explosion, scorch, light, get bolt() { return !!bolt; }, get balls() { return balls.length; } };
  }
})();
