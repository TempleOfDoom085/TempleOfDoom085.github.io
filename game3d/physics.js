/* Knights Templar 3D — rigid-body physics (v20).

   Jolt Physics (vendor/jolt, compiled to WebAssembly) runs behind the scene:
   • barrels, crates, urns and Greek-fire pots have real weight: shoulder
     them aside, or draw steel (F) and smash them into staves and shards
   • Greek fire flies when struck, bursts on impact, and sets off its
     neighbours; a waiting foe caught in it starts the fight already burned
   • slain foes go limp as jointed ragdolls, and drop their weapons
   • heavy blows shove everything lying around the duel

   Loaded in the background after the first room is up. Without WebAssembly
   (or with ⚙ Settings → Physics off) the props stay part of the scenery and
   the animated deaths are used, exactly as before. Each room's collision mesh is
   built from its own geometry; world units are metres. */
(function () {
  'use strict';
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  function init() {
  const G3D = window.G3D;
  if (!G3D || !G3D.engine || !G3D.engine.active || !G3D.engine.ctx) return;
  const E = G3D.engine, C = E.ctx, P = G3D.props, clamp = G3D.clamp;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const mobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
  const wanted = (() => { try { return JSON.parse(localStorage.getItem('kt_settings') || '{}').physics !== false; } catch (_) { return true; } })();
  const PH = G3D.physics = { on: false, swing: () => false, explode() {}, items: [], stats: () => ({ on: false }) };
  if (!wanted || typeof WebAssembly !== 'object') return;

  // Object layers and who meets whom.
  const STATIC = 0, PROP = 1, DEBRIS = 2, WALKER = 3, RAGDOLL = 4, LAYERS = 5;
  const MEETS = [[STATIC, PROP], [STATIC, DEBRIS], [STATIC, RAGDOLL], [PROP, PROP], [PROP, DEBRIS], [PROP, WALKER], [PROP, RAGDOLL], [DEBRIS, WALKER], [DEBRIS, RAGDOLL]];
  const MAX_DEBRIS = mobile ? 36 : 90;
  let J = null, iface = null, system = null, bi = null;
  let tv, tr, tq;                       // reusable Jolt vectors
  const items = PH.items;               // everything dynamic: { body, id, obj, off, kind, … }
  const walkers = { knight: null, enemy: null };
  let ground = null, spec = null, ragdoll = null, grid = null;

  async function load() {
    const mod = await import('/vendor/jolt/jolt-physics.wasm.js');
    J = await mod.default();
    const st = new J.JoltSettings();
    st.mMaxBodies = 1024; st.mMaxBodyPairs = 4096; st.mMaxContactConstraints = 2048; st.mMaxWorkerThreads = 0;
    const pairs = new J.ObjectLayerPairFilterTable(LAYERS);
    MEETS.forEach(([a, b]) => pairs.EnableCollision(a, b));
    const bpS = new J.BroadPhaseLayer(0), bpM = new J.BroadPhaseLayer(1);
    const bp = new J.BroadPhaseLayerInterfaceTable(LAYERS, 2);
    for (let i = 0; i < LAYERS; i++) bp.MapObjectToBroadPhaseLayer(i, i === STATIC ? bpS : bpM);
    st.mObjectLayerPairFilter = pairs; st.mBroadPhaseLayerInterface = bp;
    st.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, pairs, LAYERS);
    iface = new J.JoltInterface(st); J.destroy(st); J.destroy(bpS); J.destroy(bpM);
    system = iface.GetPhysicsSystem(); bi = system.GetBodyInterface();
    tv = new J.Vec3(0, 0, 0); tr = new J.RVec3(0, 0, 0); tq = new J.Quat(0, 0, 0, 1);
    PH.on = true;
    // The props leave the walkable-floor map (they can be moved now), so rebuild it.
    if (G3D.world && G3D.world.regrid) G3D.world.regrid();
  }

  const jv = (x, y, z) => { tv.Set(x, y, z); return tv; };
  const jr = p => { tr.Set(p.x, p.y, p.z); return tr; };
  const jq = q => { tq.Set(q.x, q.y, q.z, q.w); return tq; };

  // ── Bodies ────────────────────────────────────────────────────────────────
  function makeBody(shape, pos, quat, type, layer, o) {
    o = o || {};
    const cs = new J.BodyCreationSettings(shape, jr(pos), jq(quat), type, layer);
    if (o.mass) { cs.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia; const mp = cs.mMassPropertiesOverride; mp.mMass = o.mass; cs.mMassPropertiesOverride = mp; }
    cs.mFriction = o.friction != null ? o.friction : 0.6; cs.mRestitution = o.bounce || 0.05;
    cs.mLinearDamping = o.damp != null ? o.damp : 0.1; cs.mAngularDamping = o.spinDamp != null ? o.spinDamp : 0.25;
    if (o.fast) cs.mMotionQuality = J.EMotionQuality_LinearCast;
    const body = bi.CreateBody(cs); J.destroy(cs);
    if (!body || J.getPointer(body) === 0) return null;   // the world is full
    bi.AddBody(body.GetID(), o.asleep ? J.EActivation_DontActivate : J.EActivation_Activate);
    return body;
  }
  function killBody(body) { if (body) { bi.RemoveBody(body.GetID()); bi.DestroyBody(body.GetID()); } }
  const box = (x, y, z) => { const m = Math.min(x, y, z); return new J.BoxShape(jv(Math.max(x, 0.008), Math.max(y, 0.008), Math.max(z, 0.008)), Math.min(0.02, Math.max(m, 0.008) * 0.4)); };

  // Track a mesh with a dynamic body. `off` is the shape's centre in the mesh's own space.
  function track(obj, shape, off, kind, layer, o) {
    obj.updateMatrixWorld(true);
    const q = obj.getWorldQuaternion(new THREE.Quaternion()), p = off.clone().applyMatrix4(obj.matrixWorld);
    const body = makeBody(shape, p, q, J.EMotionType_Dynamic, layer, o);
    if (!body) return null;
    const it = { body, id: body.GetID(), obj, off: off.clone().multiply(obj.scale), kind, r: o.r || 0.35, h: o.h || 0.4, mass: o.mass, layer, age: 0, pos: p.clone(), vel: V() };
    items.push(it);
    return it;
  }
  function untrack(it, dispose) {
    const i = items.indexOf(it); if (i >= 0) items.splice(i, 1);
    killBody(it.body); it.body = null;
    if (dispose) {
      if (it.obj.parent) it.obj.parent.remove(it.obj);
      it.obj.traverse(m => { if (m.geometry && m.geometry.userData.shard) m.geometry.dispose(); });
    }
  }

  // ── The room as a static collision mesh ───────────────────────────────────
  const shapes = new Map();   // spec → Jolt shape, kept for the last few rooms
  function roomShape(sp) {
    if (shapes.has(sp)) { const s = shapes.get(sp); shapes.delete(sp); shapes.set(sp, s); return s; }
    const t0 = performance.now(), R = 13, cx = sp.knight.pos[0], cz = sp.knight.pos[2];
    const out = [], a = V(), b = V(), c = V(), m = new THREE.Matrix4(), im = new THREE.Matrix4();
    sp.group.updateMatrixWorld(true);
    sp.group.traverse(o => {
      if (!o.isMesh || o.isSkinnedMesh) return;
      for (let p = o; p; p = p.parent) if (p.visible === false || p.userData.phys || p.userData.noCollide || p.userData.sway || p.userData.swing) return;
      const mt = Array.isArray(o.material) ? o.material[0] : o.material, g = o.geometry, pos = g && g.attributes.position;
      if (!mt || !pos || mt.transparent || mt.isShaderMaterial || mt.blending === THREE.AdditiveBlending) return;
      if (!g.boundingSphere) g.computeBoundingSphere();
      if (o.isInstancedMesh && g.boundingSphere.radius < 0.3) return;   // loose bones and skulls
      const idx = g.index, n = (idx ? idx.count : pos.count) / 3, copies = o.isInstancedMesh ? o.count : 1;
      for (let k = 0; k < copies; k++) {
        if (o.isInstancedMesh) { o.getMatrixAt(k, im); m.multiplyMatrices(o.matrixWorld, im); } else m.copy(o.matrixWorld);
        for (let t = 0; t < n; t++) {
          const i = t * 3;
          a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m);
          if (a.y > 7 || Math.abs(a.x - cx) > 40) continue;
          b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(m);
          c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(m);
          if (Math.min(a.y, b.y, c.y) > 3.5 || Math.max(a.y, b.y, c.y) < -1.5) continue;
          if (Math.max(a.x, b.x, c.x) < cx - R || Math.min(a.x, b.x, c.x) > cx + R || Math.max(a.z, b.z, c.z) < cz - R || Math.min(a.z, b.z, c.z) > cz + R) continue;
          out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        }
      }
    });
    const nT = out.length / 9;
    if (!nT) return null;
    // Write straight into Jolt's memory: a call per vertex would take far longer.
    const vl = new J.VertexList(), tl = new J.IndexedTriangleList();
    vl.resize(nT * 3); tl.resize(nT);
    const vp = J.getPointer(vl.at(0)) >> 2, tp = J.getPointer(tl.at(0)) >> 2;
    J.HEAPF32.set(out, vp);
    const H = J.HEAPU32;
    for (let i = 0; i < nT; i++) { const w = tp + i * 5; H[w] = i * 3; H[w + 1] = i * 3 + 1; H[w + 2] = i * 3 + 2; H[w + 3] = 0; H[w + 4] = 0; }
    const ms = new J.MeshShapeSettings(); ms.mTriangleVertices = vl; ms.mIndexedTriangles = tl; ms.Sanitize();
    const res = ms.Create();
    let shape = null;
    if (res.IsValid()) { shape = res.Get(); shape.AddRef(); }
    J.destroy(vl); J.destroy(tl); J.destroy(ms);
    if (!shape) return null;
    shapes.set(sp, shape);
    if (shapes.size > 6) { const [k, s] = shapes.entries().next().value; shapes.delete(k); s.Release(); }
    PH.meshInfo = { tris: nT, ms: Math.round(performance.now() - t0) };
    return shape;
  }

  // ── Breakables ────────────────────────────────────────────────────────────
  const BARREL = Array.from({ length: 7 }, (_, i) => { const t = i / 6; return [0.32 + Math.sin(t * Math.PI) * 0.07, t * 0.9]; });
  const URN = [[0.1, 0], [0.17, 0.08], [0.23, 0.22], [0.235, 0.34], [0.18, 0.47], [0.1, 0.55], [0.095, 0.62], [0.135, 0.66]];
  const POT = [[0.09, 0], [0.16, 0.06], [0.19, 0.17], [0.17, 0.27], [0.09, 0.34], [0.075, 0.39], [0.1, 0.41]];
  const clay = () => G3D.flatMat('urnclay', '#8a4a2c', 0.75);
  const glaze = () => G3D.flatMat('firepot', '#2a1d18', 0.45);
  function vessel(profile, matl, seg) {
    const m = new THREE.Mesh(new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p[0], p[1])), seg || 22), matl);
    m.material.side = THREE.DoubleSide; m.castShadow = m.receiveShadow = true;
    return m;
  }
  P.urn = function () {
    const g = new THREE.Group(); g.add(vessel(URN, clay()));
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.236, 0.008, 5, 26), G3D.flatMat('urnband', '#3a1c10', 0.8)); band.rotation.x = Math.PI / 2; band.position.y = 0.3; g.add(band);
    g.userData.phys = 'urn';
    return g;
  };
  // Greek fire: a sealed pot with a burning wick and heat showing through the glaze.
  P.firePot = function () {
    const g = new THREE.Group(); g.add(vessel(POT, glaze()));
    [0.12, 0.22].forEach((y, i) => { const b = new THREE.Mesh(new THREE.TorusGeometry(i ? 0.187 : 0.182, 0.009, 5, 26), G3D.emissiveMat('greekfire', '#ff6a1a', 2.6)); b.rotation.x = Math.PI / 2; b.position.y = y; g.add(b); });
    const f = G3D.flame('#ff8a30', 0.16, 0.3, 1.0); f.position.y = 0.42; g.add(f);
    const gl = G3D.glow('#ff7a20', 0.9, 0.35); gl.position.y = 0.35; g.add(gl);
    g.userData.phys = 'fire';
    return g;
  };
  // Collision shape, mass and size of each kind.
  const KIND = {
    barrel: { shape: () => new J.CylinderShape(0.45, 0.36, 0.03), off: V(0, 0.45, 0), mass: 45, r: 0.4, h: 0.45, friction: 0.7 },
    crate: { shape: () => box(0.35, 0.35, 0.35), off: V(0, 0, 0), mass: 38, r: 0.45, h: 0.35, friction: 0.7 },
    urn: { shape: () => new J.CylinderShape(0.33, 0.19, 0.03), off: V(0, 0.33, 0), mass: 9, r: 0.26, h: 0.33, friction: 0.55, fragile: 4.2 },
    fire: { shape: () => new J.CylinderShape(0.205, 0.165, 0.03), off: V(0, 0.205, 0), mass: 5, r: 0.22, h: 0.2, friction: 0.5, fast: true },
  };

  // A curved piece of a turned vessel, centred on +x, with inner and outer faces and edges.
  function sector(profile, width, thick) {
    const n = profile.length, A = 3, pos = [], uv = [], idx = [];
    const ring = (r, s) => { for (let i = 0; i < n; i++) for (let k = 0; k <= A; k++) { const t = (k / A - 0.5) * width, rr = Math.max(0.01, profile[i][0] - r); pos.push(Math.cos(t) * rr, profile[i][1], Math.sin(t) * rr); uv.push(s + t / 2.1, profile[i][1]); } };
    ring(0, 0); ring(thick, 0.3);
    const o = n * (A + 1), at = (i, k) => i * (A + 1) + k;
    const quad = (p, q, r, s) => idx.push(p, q, r, q, s, r);
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < A; k++) { quad(at(i, k), at(i + 1, k), at(i, k + 1), at(i + 1, k + 1)); quad(o + at(i, k), o + at(i, k + 1), o + at(i + 1, k), o + at(i + 1, k + 1)); }
    for (let i = 0; i < n - 1; i++) { quad(at(i, 0), o + at(i, 0), at(i + 1, 0), o + at(i + 1, 0)); quad(at(i, A), at(i + 1, A), o + at(i, A), o + at(i + 1, A)); }
    for (let k = 0; k < A; k++) { quad(at(0, k), at(0, k + 1), o + at(0, k), o + at(0, k + 1)); quad(at(n - 1, k), o + at(n - 1, k), at(n - 1, k + 1), o + at(n - 1, k + 1)); }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g = g.toNonIndexed(); g.computeVertexNormals();
    return g;
  }
  // Every piece is { geo, mat, pos, quat } in the parent's space.
  function pieces(kind) {
    const out = [], Y = V(0, 1, 0);
    const lathe = (profile, n, matl, thick) => {
      for (let i = 0; i < n; i++) {
        const w = Math.PI * 2 / n * 0.98;
        out.push({ geo: sector(profile, w, thick), mat: matl, pos: V(), quat: new THREE.Quaternion().setFromAxisAngle(Y, i / n * Math.PI * 2) });
      }
    };
    if (kind === 'barrel') {
      lathe(BARREL, mobile ? 7 : 10, G3D.woodMat(false), 0.03);
      [0.15, 0.75].forEach(y => out.push({ geo: new THREE.TorusGeometry(0.36, 0.015, 5, 20), mat: G3D.flatMat('hoop', '#2c2a2a', 0.5, 0.8), pos: V(0, y, 0), quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)) }));
      for (let i = -1; i <= 1; i++) out.push({ geo: new THREE.BoxGeometry(0.18, 0.025, i ? 0.42 : 0.6), mat: G3D.woodMat(true), pos: V(i * 0.19, 0.88, 0), quat: new THREE.Quaternion() });
    } else if (kind === 'crate') {
      const s = 0.35;
      for (let f = 0; f < 6; f++) for (let k = -1; k <= 1; k += 2) {
        const ax = f >> 1, sg = f & 1 ? 1 : -1, size = [0.33, 0.66, 0.66], p = [sg * (s - 0.02), k * 0.17, 0]; size[0] = 0.035; size[1] = 0.32;
        const r = a => [a[(3 - ax) % 3], a[(4 - ax) % 3], a[(5 - ax) % 3]];
        out.push({ geo: new THREE.BoxGeometry(...r(size)), mat: G3D.woodMat(false), pos: V(...r(p)), quat: new THREE.Quaternion() });
      }
    } else {
      const prof = kind === 'fire' ? POT : URN, matl = kind === 'fire' ? glaze() : clay();
      const cut = Math.floor(prof.length / 2);
      lathe(prof.slice(0, cut + 1), 5, matl, 0.018); lathe(prof.slice(cut), kind === 'fire' ? 3 : 4, matl, 0.018);
    }
    return out;
  }
  function pushDebris(it) {
    it.debris = true;
    const list = items.filter(d => d.debris && !d.fade);
    for (let i = 0; i < list.length - MAX_DEBRIS; i++) list[i].fade = 1;
  }
  const bb = new THREE.Box3(), ctr = V(), sz = V();
  function shatter(it, dir, power) {
    if (!it.body || it.broken) return;
    it.broken = true;
    const o = it.obj, root = spec.group, base = it.pos.clone(), vel = it.vel.clone(), kind = it.kind;
    o.updateMatrixWorld(true);
    const mw = o.matrixWorld.clone();
    untrack(it, true);
    pieces(kind).forEach(pc => {
      pc.geo.computeBoundingBox(); bb.copy(pc.geo.boundingBox); bb.getCenter(ctr); bb.getSize(sz);
      pc.geo.translate(-ctr.x, -ctr.y, -ctr.z); pc.geo.userData.shard = true;
      const m = new THREE.Mesh(pc.geo, pc.mat); m.castShadow = !mobile; m.receiveShadow = true;
      m.userData.phys = 'debris';
      m.position.copy(ctr).applyQuaternion(pc.quat).add(pc.pos).applyMatrix4(mw);
      m.quaternion.setFromRotationMatrix(mw).multiply(pc.quat);
      root.add(m);
      const d = track(m, box(sz.x / 2, sz.y / 2, sz.z / 2), V(), 'debris', DEBRIS, { mass: Math.max(0.3, sz.x * sz.y * sz.z * 600), r: 0.12, h: 0.05, friction: 0.8, spinDamp: 0.5 });
      if (!d) { root.remove(m); pc.geo.dispose(); return; }
      const away = m.position.clone().sub(base).normalize().multiplyScalar(power * rnd(0.35, 0.8));
      const v = vel.clone().multiplyScalar(0.5).add(away).addScaledVector(dir, power * rnd(0.5, 1)); v.y += rnd(0.6, 1.8);
      d.body.SetLinearVelocity(jv(v.x, v.y, v.z)); d.body.SetAngularVelocity(jv(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)));
      pushDebris(d);
    });
    E.burst('smoke', base, 12, kind === 'urn' ? '#a07050' : '#8a7458', 1.2);
    sound(kind === 'urn' || kind === 'fire' ? 'clay' : 'wood', 1);
  }

  // ── Forces ────────────────────────────────────────────────────────────────
  function launch(it, v) { it.body.SetLinearVelocity(jv(v.x, v.y, v.z)); it.body.SetAngularVelocity(jv(rnd(-4, 4), rnd(-3, 3), rnd(-4, 4))); bi.ActivateBody(it.id); }
  // Push everything near `pos` outward; `breakR` metres and closer shatters.
  function blast(pos, radius, power, breakR) {
    items.slice().forEach(it => {
      if (!it.body || it.fused) return;
      const d = it.pos.distanceTo(pos); if (d > radius) return;
      const k = 1 - d / radius, dir = it.pos.clone().sub(pos).setY(0).normalize(); dir.y = 0.55; dir.normalize();
      if (d < breakR && KIND[it.kind]) {
        if (it.kind === 'fire') { it.fused = true; it.fuse = 0.08 + d * 0.09; return; }   // chain reaction
        shatter(it, dir, power * k * 0.8 + 1); return;
      }
      const light = clamp(12 / Math.max(it.mass || 1, 4), 0.25, 1.3);
      launch(it, it.vel.clone().addScaledVector(dir, power * k * light));
    });
    if (ragdoll && ragdoll.a.ragdoll.t > 0.1) shove(ragdoll, pos, power * 0.5, radius);   // not the blow that felled him
  }

  function explode(pos, o) {
    o = o || {};
    if (G3D.vfx) G3D.vfx.explosion(pos, o.size || 1);
    E.shake(0.55); E.punch(1.1);
    if (E.impactOn !== false && !C.reducedMotion) E.slowT = Math.max(E.slowT, 0.22);
    sound('boom', 1);
    blast(pos, 4.2, 9, 1.9);
    scorchFoe(pos);
  }
  // A foe still watching from across the room starts the fight wounded.
  function scorchFoe(pos) {
    const e = C.enemy, W = G3D.world;
    if (!e || !e.lurking || !W || !W.roam.lurk || e.home.distanceTo(V(pos.x, e.home.y, pos.z)) > 2.7) return;
    W.engage();
    if (!STATE.inCombat) return;
    const dmg = Math.min(20, Math.round(STATE.enemyMaxHp * 0.25));
    STATE.enemyHp = Math.max(1, STATE.enemyHp - dmg);
    if (typeof updateEnemyHP === 'function') updateEnemyHP();
    if (typeof addLog === 'function') addLog('🔥 Greek fire engulfs your foe before a blade is raised — ' + dmg + ' damage!', 'crit');
    e.play('stagger', 0.9);
  }

  // ── Drawing steel outside combat ──────────────────────────────────────────
  let swingT = 0, swingN = 0;
  function reach() {
    const k = C.knight, f = V(Math.sin(k.facing), 0, Math.cos(k.facing));
    return { k, f, at: k.home.clone().addScaledVector(f, 0.95).setY(k.home.y + 0.6) };
  }
  // The nearest breakable within `r` of the knight, if any.
  function near(r) {
    let best = null, bd = r; const h = C.knight && C.knight.home; if (!h) return null;
    items.forEach(it => { if (!KIND[it.kind] || !it.body) return; const d = Math.hypot(it.pos.x - h.x, it.pos.z - h.z); if (d < bd) { bd = d; best = it; } });
    return best;
  }
  function swing() {
    const W = G3D.world;
    if (!PH.on || !W || !W.canRoam() || swingT > 0 || !C.knight || C.knight.anim) return false;
    const n = near(1.7), k = C.knight;
    if (n) k.facing = Math.atan2(n.pos.x - k.home.x, n.pos.z - k.home.z);   // square up to it
    swingT = 0.62; swingN++;
    k.play('attack', 0.55, () => {
      const { f, at } = reach(); let hit = 0;
      items.slice().forEach(it => {
        if (!it.body || it.fused) return;
        const dx = it.pos.x - at.x, dz = it.pos.z - at.z;
        if (Math.hypot(dx, dz) > 0.85 + it.r * 0.5 || Math.abs(it.pos.y - at.y) > 1.1) return;
        hit++;
        if (it.kind === 'fire') hurl(it, f);
        else if (KIND[it.kind]) shatter(it, f, 3.2);
        else launch(it, f.clone().multiplyScalar(rnd(2.5, 4.5)).setY(rnd(1, 2.4)));
      });
      if (hit) {
        E.burst('spark', at, 16, '#ffd9a0', 2.4); E.shake(0.16);
        if (E.impactOn !== false && !C.reducedMotion) E.stopT = Math.max(E.stopT, 0.045);
        if (G3D.juice) G3D.juice.shockwave(at, '#ffe0b0', 0.9, true);
      } else sound('whoosh', 0.6);
      const e = C.enemy;
      if (e && e.lurking && Math.hypot(e.home.x - at.x, e.home.z - at.z) < 1.2) W.engage();
    }, { v: swingN % 2 ? 'slash' : 'overhead' });
    return true;
  }
  // Struck with the flat, a fire-pot flies — toward the waiting foe if he is roughly ahead.
  function hurl(it, f) {
    const e = C.enemy, dir = f.clone(); let speed = 8;
    if (e && e.lurking) {
      const to = e.home.clone().sub(it.pos).setY(0), d = to.length(); to.normalize();
      if (to.dot(f) > 0.55) { dir.copy(to); speed = clamp(d / 0.6, 4, 11); }
    }
    it.fused = true; it.fuse = 1.3; it.flying = 0; it.speed = speed;
    launch(it, dir.multiplyScalar(speed).setY(2.4));
    sound('clay', 0.5);
  }
  function updateFuse(it, dt) {
    it.fuse -= dt;
    let go = it.fuse <= 0;
    if (it.flying != null) {
      it.flying += dt;
      if (it.flying > 0.06 && Math.hypot(it.vel.x, it.vel.z) < it.speed * 0.55) go = true;   // hit something
      const e = C.enemy; if (e && e.lurking && Math.hypot(e.home.x - it.pos.x, e.home.z - it.pos.z) < 0.7) go = true;
      if (Math.random() < 0.7) E.burst('ember', it.pos, 2, '#ff8a30', 0.8);
    }
    if (!go) return;
    const p = it.pos.clone();
    it.fused = false; shatter(it, V(), 5); explode(p);
  }

  // ── Ragdolls ──────────────────────────────────────────────────────────────
  // [joint, parent, shape, centre below the joint, mass]
  const BONES = [
    ['hips', null, s => box(0.15 * s, 0.1 * s, 0.11 * s), [0, 0, 0], 14],
    ['torso', 'hips', s => box(0.2 * s, 0.24 * s, 0.13 * s), [0, 0.33, 0], 26],
    ['neck', 'torso', s => new J.SphereShape(0.13 * s), [0, 0.14, 0], 6],
    ['armL', 'torso', s => new J.CapsuleShape(0.1 * s, 0.055 * s), [0, -0.15, 0], 4], ['armR', 'torso', s => new J.CapsuleShape(0.1 * s, 0.055 * s), [0, -0.15, 0], 4],
    ['foreL', 'armL', s => new J.CapsuleShape(0.13 * s, 0.045 * s), [0, -0.18, 0], 3], ['foreR', 'armR', s => new J.CapsuleShape(0.13 * s, 0.045 * s), [0, -0.18, 0], 3],
    ['legL', 'hips', s => new J.CapsuleShape(0.15 * s, 0.075 * s), [0, -0.23, 0], 9], ['legR', 'hips', s => new J.CapsuleShape(0.15 * s, 0.075 * s), [0, -0.23, 0], 9],
    ['shinL', 'legL', s => new J.CapsuleShape(0.17 * s, 0.06 * s), [0, -0.24, 0], 5], ['shinR', 'legR', s => new J.CapsuleShape(0.17 * s, 0.06 * s), [0, -0.24, 0], 5],
  ];
  const CONE = { torso: 0.45, neck: 0.7, arm: 1.35, leg: 0.95 };
  const LIMP = { risen: 1, peasant: 1, cinder: 1 };   // the bosses and the wraith keep their staged deaths

  function canRagdoll(a) { return PH.on && !!spec && !!a && !a.ragdoll && !!LIMP[a.kind] && !!a.R.hips && !!a.R.legL && !!a.R.shinL; }
  function startRagdoll(a, dir, power) {
    if (!canRagdoll(a)) return false;
    dropRagdoll();
    const R = a.R, s = R.root.scale.x || 1, rd = { a, parts: {}, joints: [], t: 0 };
    a.offset.set(0, 0, 0); R.root.updateMatrixWorld(true);
    const wp = V(), wq = new THREE.Quaternion(), ax = V();
    for (const [name, , shape, c, mass] of BONES) {
      const g = R[name]; g.getWorldPosition(wp); g.getWorldQuaternion(wq);
      const off = V(...c).multiplyScalar(s);
      const body = makeBody(shape(s), off.clone().applyQuaternion(wq).add(wp), wq, J.EMotionType_Dynamic, RAGDOLL, { mass, friction: 0.9, damp: 0.15, spinDamp: 0.9, fast: name === 'torso' });
      if (!body) { Object.values(rd.parts).forEach(p => killBody(p.body)); return false; }
      const up = name === 'torso' || name === 'neck' ? 1.25 : name === 'hips' ? 0.9 : 1;
      body.SetLinearVelocity(jv(dir.x * power * up + rnd(-0.3, 0.3), 1.5 * up + rnd(0, 0.4), dir.z * power * up + rnd(-0.3, 0.3)));
      rd.parts[name] = { body, g, off };
    }
    for (const [name, parent] of BONES) {
      if (!parent) continue;
      const g = R[name], hinge = /^(fore|shin)/.test(name);
      g.getWorldPosition(wp); g.getWorldQuaternion(wq);
      let cs;
      if (hinge) {
        // Elbows bend forward, knees back; limits are measured from the pose at the moment of death.
        cs = new J.HingeConstraintSettings(); cs.mSpace = J.EConstraintSpace_WorldSpace;
        cs.mPoint1 = cs.mPoint2 = jr(wp);
        ax.set(1, 0, 0).applyQuaternion(wq); cs.mHingeAxis1 = cs.mHingeAxis2 = jv(ax.x, ax.y, ax.z);
        ax.set(0, 1, 0).applyQuaternion(wq); cs.mNormalAxis1 = cs.mNormalAxis2 = jv(ax.x, ax.y, ax.z);
        const now = g.rotation.x, lo = name[0] === 's' ? 0 : -2.3, hi = name[0] === 's' ? 2.3 : 0;
        cs.mLimitsMin = clamp(lo - now, -3.1, 0); cs.mLimitsMax = clamp(hi - now, 0, 3.1);
        cs.mMaxFrictionTorque = 1.5;
      } else {
        cs = new J.SwingTwistConstraintSettings(); cs.mSpace = J.EConstraintSpace_WorldSpace;
        cs.mPosition1 = cs.mPosition2 = jr(wp);
        ax.set(0, name === 'torso' || name === 'neck' ? 1 : -1, 0).applyQuaternion(wq); cs.mTwistAxis1 = cs.mTwistAxis2 = jv(ax.x, ax.y, ax.z);
        ax.set(1, 0, 0).applyQuaternion(wq); cs.mPlaneAxis1 = cs.mPlaneAxis2 = jv(ax.x, ax.y, ax.z);
        const cone = CONE[name.replace(/[LR]$/, '')];
        cs.mNormalHalfConeAngle = cs.mPlaneHalfConeAngle = cone; cs.mTwistMinAngle = -0.5; cs.mTwistMaxAngle = 0.5;
        cs.mMaxFrictionTorque = 3;
      }
      const j = cs.Create(rd.parts[parent].body, rd.parts[name].body); J.destroy(cs);
      system.AddConstraint(j); rd.joints.push(j);
    }
    ragdoll = rd; a.ragdoll = { t: 0 }; a.anim = null; a.walk = null;
    dropWeapon(a, dir, power);
    return true;
  }
  // The weapon leaves the hand and stays on the floor.
  function dropWeapon(a, dir, power) {
    const w = a.R.weapon; if (!w || !w.parent) return;
    w.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(w.matrixWorld).invert(), m = new THREE.Matrix4(), b = new THREE.Box3(), one = new THREE.Box3();
    w.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); one.copy(o.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld)); b.union(one); const i = a.mats.indexOf(o.material); if (i >= 0) { a.mats.splice(i, 1); o.material.emissive.copy(o.material.userData.baseEmissive); o.material.emissiveIntensity = o.material.userData.baseEI; } } });
    if (b.isEmpty()) return;
    spec.group.attach(w); w.userData.phys = 'weapon';
    const c = b.getCenter(V()), z = b.getSize(V()).multiply(w.scale).multiplyScalar(0.5);
    const it = track(w, box(z.x, z.y, z.z), c, 'weapon', DEBRIS, { mass: 3, r: 0.4, h: 0.05, friction: 0.7, fast: true });
    if (it) { launch(it, V(dir.x * power * 0.8 + rnd(-1, 1), rnd(2, 3.2), dir.z * power * 0.8 + rnd(-1, 1))); pushDebris(it); }
  }
  function shove(rd, pos, power, radius) {
    Object.values(rd.parts).forEach(p => {
      const q = p.body.GetPosition(), d = V(q.GetX() - pos.x, q.GetY() - pos.y, q.GetZ() - pos.z), l = d.length();
      if (l > radius) return;
      d.setY(Math.abs(d.y) + 0.4).normalize().multiplyScalar(power * (1 - l / radius));
      const v = p.body.GetLinearVelocity(); p.body.SetLinearVelocity(jv(v.GetX() + d.x, v.GetY() + d.y, v.GetZ() + d.z)); bi.ActivateBody(p.body.GetID());
    });
  }
  function dropRagdoll() {
    if (!ragdoll) return;
    ragdoll.joints.forEach(j => system.RemoveConstraint(j));
    Object.values(ragdoll.parts).forEach(p => killBody(p.body));
    ragdoll = null;
  }
  const want = new THREE.Matrix4(), pinv = new THREE.Matrix4(), one = V(), jp = V(), jqn = new THREE.Quaternion(), junk = V();
  function poseRagdoll() {
    const R = ragdoll.a.R, s = R.root.scale.x || 1; one.set(s, s, s);
    for (const [name] of BONES) {
      const p = ragdoll.parts[name], q = p.body.GetRotation(), x = p.body.GetPosition();
      jqn.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW());
      jp.set(x.GetX(), x.GetY(), x.GetZ()).sub(junk.copy(p.off).applyQuaternion(jqn));
      want.compose(jp, jqn, one);
      p.g.parent.updateWorldMatrix(name === 'hips', false);
      want.premultiply(pinv.copy(p.g.parent.matrixWorld).invert());
      want.decompose(p.g.position, p.g.quaternion, junk);
      p.g.updateMatrixWorld(false);
    }
  }

  // ── Walkers: the knight and his foe push things aside ─────────────────────
  function walker(key, actor, dt) {
    const w = walkers[key], alive = actor && !actor.dead && !actor.ragdoll && actor.emerge == null && actor.R.root.visible;
    if (!alive) { if (w) { killBody(w); walkers[key] = null; } return; }
    const p = actor.R.root.position, at = V(p.x, p.y + 0.85, p.z), q = new THREE.Quaternion();
    if (!w) { walkers[key] = makeBody(new J.CapsuleShape(0.5, 0.3), at, q, J.EMotionType_Kinematic, WALKER, {}); return; }
    const c = w.GetPosition();
    if (Math.hypot(c.GetX() - at.x, c.GetZ() - at.z) > 1.2) bi.SetPosition(w.GetID(), jr(at), J.EActivation_Activate);   // teleported
    else w.MoveKinematic(jr(at), jq(q), dt);
  }
  // Shoving something heavy slows the knight; wedged against a wall it stops him.
  function drag(x, z, dx, dz) {
    let k = 1;
    items.forEach(it => {
      if (!KIND[it.kind] || !it.body) return;
      const ox = it.pos.x - x, oz = it.pos.z - z, d = Math.hypot(ox, oz);
      if (d > it.r + 0.34 || (ox * dx + oz * dz) <= 0) return;
      let f = it.mass > 20 ? 0.45 : 0.8;
      if (d < it.r + 0.12) f = 0;                                    // pressed right up to it and it isn't giving way
      k = Math.min(k, f);
    });
    return k;
  }

  // ── Dressing the rooms ────────────────────────────────────────────────────
  // Extra things to break, set along the walls clear of the duel, the exits and the camera.
  const CLUTTER = {
    chapel: ['urn', 'urn', 'fire'], cloister: ['urn', 'urn', 'barrel', 'urn'], armory: ['stack', 'fire', 'barrel'], scriptorium: ['urn', 'crate', 'urn'],
    barracks: ['barrel', 'stack', 'crate', 'urn'], infirmary: ['urn', 'urn', 'crate'], tower: ['crate', 'fire', 'urn'], courtyard: ['stack', 'barrel', 'fire', 'fire', 'barrel'],
    crypt: ['urn', 'urn', 'urn', 'fire'], catacombs: ['urn', 'urn', 'fire', 'urn'], lair: ['urn', 'fire', 'fire', 'urn'], hall: ['barrel', 'barrel', 'urn', 'fire'],
    treasury: ['stack', 'urn', 'urn', 'crate'], throne: ['urn', 'urn', 'fire'], gallery: ['urn', 'urn', 'urn'], dungeon: ['barrel', 'crate', 'fire', 'urn'],
    watchtower: ['barrel', 'crate', 'fire'], ossuary: ['urn', 'urn', 'urn', 'fire'], emberstair: ['fire', 'fire', 'urn'], forge: ['stack', 'barrel', 'fire', 'fire'], vault: ['fire', 'fire', 'fire', 'urn'],
  };
  function dress(sp, g) {
    if (sp._dressed) return; sp._dressed = true;
    const r = ROOMS[C.roomId], list = CLUTTER[r && r.type]; if (!list) return;
    let seed = 7; for (const ch of C.roomId) seed = (seed * 31 + ch.charCodeAt(0)) % 9973;
    const R = G3D.rng(seed), K = sp.knight.pos, N = sp.enemy.pos, mid = V((K[0] + N[0]) / 2, 0, (K[2] + N[2]) / 2);
    const axis = V(N[0] - K[0], 0, N[2] - K[2]), L = axis.length(); axis.normalize();
    const side = V(-axis.z, 0, axis.x); if (side.z < 0) side.negate();
    const lens = mid.clone().addScaledVector(side, 2.8 + L * 0.6);
    const segD = (x, z, a, b) => { const vx = b.x - a.x, vz = b.z - a.z, t = clamp(((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz || 1), 0, 1); return Math.hypot(x - a.x - vx * t, z - a.z - vz * t); };
    const kp = V(...K), ep = V(...N), keep = [];
    if (sp.npc && r.npc) keep.push(sp.npc.pos); if (sp.relic) keep.push(sp.relic); if (sp.scroll) keep.push(sp.scroll);
    const zones = G3D.world ? G3D.world.roam.zones : [];
    const cells = [], n = g.n, cam = sp.cam.pos, look = sp.cam.look;
    for (let j = 4; j < n - 4; j++) for (let i = 4; i < n - 4; i++) {
      if (!g.ok[j * n + i]) continue;
      const x = g.x0 + (i + 0.5) * g.cell, z = g.z0 + (j + 0.5) * g.cell;
      if (z > cam[2] - 2.4 || segD(x, z, kp, ep) < 1.35 || segD(x, z, mid, lens) < 1.3) continue;
      if (keep.some(p => Math.hypot(p[0] - x, p[2] - z) < 1.25) || zones.some(q => Math.hypot(q.c.x - x, q.c.z - z) < 1.3 || segD(x, z, kp, q.c) < 0.8)) continue;
      let edge = 9;   // steps to the nearest wall or prop
      for (let k = 1; k <= 4 && edge === 9; k++) if (!g.ok[j * n + i + k] || !g.ok[j * n + i - k] || !g.ok[(j + k) * n + i] || !g.ok[(j - k) * n + i]) edge = k;
      if (edge > 3 || edge < 2) continue;
      const vx = x - cam[0], vz = z - cam[2], lx = look[0] - cam[0], lz = look[2] - cam[2];
      if ((vx * lx + vz * lz) / (Math.hypot(vx, vz) * Math.hypot(lx, lz) || 1) < 0.78) continue;   // in shot
      cells.push({ x, z, w: Math.hypot(x - K[0], z - K[2]) + R() * 5 });
    }
    cells.sort((a, b) => a.w - b.w);
    const used = []; items.forEach(it => used.push(it.pos));
    list.forEach(kind => {
      const c = cells.find(c => !used.some(u => Math.hypot(u.x - c.x, u.z - c.z) < 0.95)); if (!c) return;
      used.push(c);
      const y = g.floorY(c.x, c.z), a = R() * 6.28;
      const put = (o, dx, dy, dz, ry) => { o.position.set(c.x + dx, y + dy, c.z + dz); o.rotation.y = ry; sp.group.add(o); };
      if (kind === 'urn') put(P.urn(), 0, 0.005, 0, a);
      else if (kind === 'fire') put(P.firePot(), 0, 0.005, 0, a);
      else if (kind === 'barrel') put(P.barrel(), 0, 0.005, 0, a);
      else if (kind === 'crate') put(P.crate(), 0, 0.355, 0, a);
      else { put(P.crate(), 0, 0.355, 0, a); put(P.crate(), 0.05, 1.06, 0.03, a + 0.35); put(P.urn(), 0.05, 1.415, 0.03, 0); }
    });
  }

  // ── Room changes ──────────────────────────────────────────────────────────
  function clearRoom() {
    dropRagdoll();
    items.slice().forEach(it => untrack(it, it.fade > 0));
    ['knight', 'enemy'].forEach(k => { killBody(walkers[k]); walkers[k] = null; });
    killBody(ground); ground = null; spec = null;
  }
  // Called once the room's floor map is ready (game3d/world.js).
  PH.setRoom = function (sp, g) {
    if (!PH.on || (sp === spec && ground)) return;
    clearRoom();
    const shape = roomShape(sp); if (!shape) return;
    spec = sp; grid = g;
    ground = makeBody(shape, V(), new THREE.Quaternion(), J.EMotionType_Static, STATIC, { friction: 0.8 });
    const adopt = () => {
      const found = []; sp.group.traverse(o => { if (o.userData.phys && !items.some(it => it.obj === o)) found.push(o); });
      found.forEach(o => {
        const kind = o.userData.phys, d = KIND[kind];
        if (d) track(o, d.shape(), d.off, kind, PROP, { mass: d.mass, r: d.r, h: d.h, friction: d.friction, fast: d.fast, spinDamp: 0.5 });
      });
    };
    adopt(); if (g) dress(sp, g); adopt();
    system.OptimizeBroadPhase();
  };

  // ── Every frame ───────────────────────────────────────────────────────────
  let bumpT = 0;
  function frame(dt) {
    if (!PH.on || !spec || spec !== C.room) return;
    swingT = Math.max(0, swingT - dt); bumpT = Math.max(0, bumpT - dt);
    if (dt < 1e-4) return;
    const h = Math.min(dt, 1 / 20);
    walker('knight', C.knight, h); walker('enemy', C.enemy, h);
    if (ragdoll && ragdoll.a !== C.enemy) dropRagdoll();
    iface.Step(h, h > 1 / 45 ? 2 : 1);
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]; if (!it || !it.body) continue;
      it.age += dt;
      if (it.fade) { it.fade -= dt * 1.5; if (it.fade <= 0) { untrack(it, true); continue; } it.obj.scale.setScalar(Math.max(0.01, it.fade)); }
      if (it.body.IsActive()) {
        const p = it.body.GetPosition(), q = it.body.GetRotation(), v = it.body.GetLinearVelocity();
        const was = it.vel.length(); it.vel.set(v.GetX(), v.GetY(), v.GetZ()); const lost = was - it.vel.length();
        it.pos.set(p.GetX(), p.GetY(), p.GetZ());
        it.obj.quaternion.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW());
        it.obj.position.copy(it.off).applyQuaternion(it.obj.quaternion).negate().add(it.pos);
        if (it.pos.y < -4) { untrack(it, true); continue; }
        if (lost > 1.6 && bumpT <= 0 && it.age > 0.3) { bumpT = 0.07; sound(it.kind === 'weapon' ? 'steel' : it.kind === 'urn' ? 'clay' : 'thud', clamp(lost / 7, 0.1, 0.7)); }
        const kd = KIND[it.kind];
        if (kd && kd.fragile && lost > kd.fragile && it.age > 0.5) { shatter(it, V(), 1.6); continue; }
      }
      if (it.fused) updateFuse(it, dt);
    }
    if (ragdoll) poseRagdoll();
  }

  // ── Sound: short synthesised knocks, only while the player has sound on ───
  let noise = null, lastSound = 0;
  function sound(kind, vol) {
    if (!STATE.audioPlaying || typeof window.getAudioCtx !== 'function') return;
    try {
      const ctx = window.getAudioCtx(); if (!ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime; if (t - lastSound < 0.02 && kind !== 'boom') return; lastSound = t;
      if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      const S = { wood: [700, 1.2, 0.22, 130], clay: [3200, 2.5, 0.16, 0], thud: [240, 1, 0.12, 80], steel: [4200, 9, 0.35, 0], whoosh: [900, 0.8, 0.18, 0], boom: [260, 0.6, 1.5, 48] }[kind];
      const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      n.buffer = noise; f.type = kind === 'boom' ? 'lowpass' : 'bandpass'; f.frequency.value = S[0] * rnd(0.85, 1.15); f.Q.value = S[1];
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol * (kind === 'boom' ? 0.9 : 0.4)), t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + S[2]);
      n.connect(f).connect(g).connect(ctx.destination); n.start(t, Math.random() * 0.4); n.stop(t + S[2] + 0.02);
      if (S[3]) {
        const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.setValueAtTime(S[3] * 1.6, t); o.frequency.exponentialRampToValueAtTime(S[3] * 0.6, t + S[2]);
        og.gain.setValueAtTime(vol * 0.5, t); og.gain.exponentialRampToValueAtTime(0.0001, t + S[2]); o.connect(og).connect(ctx.destination); o.start(t); o.stop(t + S[2] + 0.02);
      }
    } catch (_) {}
  }

  // ── Wire into the engine ──────────────────────────────────────────────────
  // The killing blow throws the body away from the knight; heavy blows stir the room.
  const prevImpact = E.onImpact;
  E.onImpact = function (who, flag, pos) {
    if (prevImpact) prevImpact(who, flag, pos);
    if (!PH.on || !spec || who === 'parry') return;
    const k = C.knight, e = C.enemy;
    if (who === 'enemy' && e) {
      const final = STATE.enemyHp <= 0, dir = V(Math.sin(k.rot), 0, Math.cos(k.rot));
      if (final && !e.ragdoll) startRagdoll(e, dir, flag ? 2.7 : 1.8);
      else if (e.ragdoll && ragdoll) shove(ragdoll, k.home.clone().setY(0.6), 2, 4);
      if (final || flag) blast(pos.clone().setY(0.2), final ? 3.4 : 2.6, final ? 4.5 : 3, final ? 1.5 : 1.0);
    } else if (who === 'knight' && !flag && e && (e.kind === 'warden' || e.kind === 'necromancer')) blast(pos.clone().setY(0.2), 3, 4.5, 1.2);
  };
  // Deaths that didn't come from a blow (burning, bleeding) still go limp.
  E.onSlain = function (a) { if (a.ragdoll) return true; const d = a.home.clone().sub(C.knight.home).setY(0).normalize(); return startRagdoll(a, d, 1.2); };
  const prevFrame = E.onFrame;
  E.onFrame = function (dt) { if (prevFrame) prevFrame(dt); frame(dt); };
  const prevRoom = E.onRoom;
  E.onRoom = function (id, sp) { if (PH.on) clearRoom(); if (prevRoom) prevRoom(id, sp); };

  window.addEventListener('keydown', ev => {
    const t = ev.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat || STATE.inCombat || E.cinema || ev.key.toLowerCase() !== 'f') return;
    if (swing()) { ev.preventDefault(); ev.stopImmediatePropagation(); }
  }, true);

  Object.assign(PH, {
    swing, explode, near, drag, blast, startRagdoll, canRagdoll,
    // The breakable under a pointer ray, for clicking on things.
    pick(ray) { let best = null, bd = 99; const s = new THREE.Sphere(), p = V(); items.forEach(it => { if (!KIND[it.kind] || !it.body) return; s.set(it.pos, Math.max(it.r, it.h)); if (ray.intersectSphere(s, p)) { const d = p.distanceTo(ray.origin); if (d < bd) { bd = d; best = it; } } }); return best; },
    stats: () => ({ on: PH.on, bodies: system ? system.GetNumBodies() : 0, active: system ? system.GetNumActiveBodies(J.EBodyType_RigidBody) : 0, items: items.length, debris: items.filter(i => i.debris).length, ragdoll: !!ragdoll, mesh: PH.meshInfo, free: iface ? iface.sGetFreeMemory() : 0 }),
  });
  const start = () => load().catch(e => { PH.on = false; console.warn('[physics] unavailable, using the static scenery', e); });
  if (window.requestIdleCallback) requestIdleCallback(start, { timeout: 2500 }); else setTimeout(start, 900);
  }
})();
