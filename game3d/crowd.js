/* Knights Templar 3D — pathfinding and crowds (v20).

   Recast & Detour (vendor/recast, WebAssembly) builds a navigation mesh over
   the same walkable floor the knight uses (game3d/nav.js), then:
   • tap or click the floor and the knight finds his way round what's between
   • a foe that has seen you stalks you through the room instead of standing still
   • rats run as a pack, steering round one another, the knight and the walls
   Without WebAssembly everything falls back to the simpler movement. */
(function () {
  'use strict';
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  function init() {
  const G3D = window.G3D;
  if (!G3D || !G3D.engine || !G3D.engine.active || !G3D.engine.ctx) return;
  const E = G3D.engine, C = E.ctx;
  const CR = G3D.crowd = { ready: false, path: () => null, add: () => null, remove() {}, gen: 0 };
  if (typeof WebAssembly !== 'object') return;
  let R = null, floor = null, mesh = null, query = null, crowd = null, spec = null, hero = null;

  async function load() {
    const [api, wasm] = await Promise.all([import('/vendor/recast/recast-navigation.js'), import('/vendor/recast/recast-navigation.wasm.js')]);
    await api.init(() => wasm.default());
    R = api;
    if (G3D.world && G3D.world.regrid) G3D.world.regrid();
  }

  function clear() {
    if (crowd) crowd.destroy(); if (query) query.destroy(); if (mesh) mesh.destroy();
    crowd = query = mesh = hero = spec = floor = null; CR.ready = false; CR.gen++;
  }
  // The floor map's open cells become the input triangles, merged into long strips per row.
  function geometry(g) {
    const pos = [], idx = [], n = g.n, c = g.cell;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (!g.ok[j * n + i]) continue;
      const y = Math.max(0, g.height[j * n + i]); let e = i + 1;
      while (e < n && g.ok[j * n + e] && Math.abs(Math.max(0, g.height[j * n + e]) - y) < 0.01) e++;
      const x0 = g.x0 + i * c, x1 = g.x0 + e * c, z0 = g.z0 + j * c, z1 = z0 + c, b = pos.length / 3;
      pos.push(x0, y, z0, x1, y, z0, x0, y, z1, x1, y, z1); idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      i = e - 1;
    }
    return [pos, idx];
  }
  CR.setRoom = function (sp, g) {
    if (!R || (g && g === floor)) return;
    clear(); if (!g) return;
    floor = g;
    const t0 = performance.now(), [pos, idx] = geometry(g); if (!idx.length) return;
    // The floor map already keeps a body's width from the walls, so no further erosion here.
    const res = R.generateSoloNavMesh(pos, idx, { cs: 0.1, ch: 0.05, walkableHeight: 20, walkableClimb: 7, walkableRadius: 0, walkableSlopeAngle: 50, maxEdgeLen: 40, maxSimplificationError: 1.0, minRegionArea: 4, mergeRegionArea: 20 });
    if (!res.success) { console.warn('[crowd] navmesh failed:', res.error); return; }
    mesh = res.navMesh; query = new R.NavMeshQuery(mesh); crowd = new R.Crowd(mesh, { maxAgents: 32, maxAgentRadius: 0.5 });
    spec = sp; CR.ready = true; CR.ms = Math.round(performance.now() - t0);
  };

  // Waypoints from a to b, or null when there's no way through.
  CR.path = function (a, b) {
    if (!CR.ready) return null;
    const r = query.computePath({ x: a.x, y: a.y || 0, z: a.z }, { x: b.x, y: b.y || 0, z: b.z }, { halfExtents: { x: 0.6, y: 1, z: 0.6 } });
    if (!r.success || !r.path.length) return null;
    const pts = r.path.map(p => new THREE.Vector3(p.x, 0, p.z)), end = pts[pts.length - 1];
    if (Math.hypot(end.x - b.x, end.z - b.z) > 0.5) return null;
    if (pts.length > 1 && Math.hypot(pts[0].x - a.x, pts[0].z - a.z) < 0.25) pts.shift();
    return pts;
  };
  CR.add = function (p, o) {
    if (!CR.ready) return null;
    const near = query.findClosestPoint({ x: p.x, y: p.y || 0, z: p.z }, { halfExtents: { x: 1, y: 1, z: 1 } });
    if (!near.success) return null;
    const a = crowd.addAgent(near.point, Object.assign({ radius: 0.35, height: 1.8, maxAcceleration: 6, maxSpeed: 1.2, collisionQueryRange: 2.5, pathOptimizationRange: 6, separationWeight: 1.5 }, o));
    if (!a || a.agentIndex < 0) return null;
    return { a, gen: CR.gen, goal: null };
  };
  // An agent from a room that has since gone is simply dead.
  CR.live = h => !!h && CR.ready && h.gen === CR.gen;
  CR.remove = h => { if (CR.live(h)) crowd.removeAgent(h.a); };
  CR.go = function (h, p, speed) {
    if (!CR.live(h)) return;
    if (speed != null && h.speed !== speed) { h.speed = speed; h.a.maxSpeed = speed; h.a.maxAcceleration = speed * 6; }
    if (h.goal && Math.hypot(h.goal.x - p.x, h.goal.z - p.z) < 0.15) return;
    const near = query.findClosestPoint({ x: p.x, y: p.y || 0, z: p.z }, { halfExtents: { x: 1.2, y: 1, z: 1.2 } });
    if (near.success) { h.goal = { x: p.x, z: p.z }; h.a.requestMoveTarget(near.point); }
  };

  function frame(dt) {
    if (!CR.ready || spec !== C.room || dt < 1e-4) return;
    const k = C.knight;
    // The knight is part of the crowd too, so everything steers round him.
    if (k && !k.dead) {
      if (!hero) hero = CR.add(k.home, { radius: 0.4, maxSpeed: 5, separationWeight: 0, updateFlags: 0 });
      else { const p = hero.a.position(); if (Math.hypot(p.x - k.home.x, p.z - k.home.z) > 0.08) hero.a.teleport({ x: k.home.x, y: k.home.y, z: k.home.z }); }
    }
    if (crowd.getAgentCount()) crowd.update(Math.min(dt, 0.05));
  }
  const prevFrame = E.onFrame, prevRoom = E.onRoom;
  E.onFrame = function (dt) { if (prevFrame) prevFrame(dt); frame(dt); };
  E.onRoom = function (id, sp) { clear(); if (prevRoom) prevRoom(id, sp); };
  CR.stats = () => ({ ready: CR.ready, ms: CR.ms, agents: crowd ? crowd.getActiveAgentCount ? crowd.getActiveAgentCount() : 0 : 0 });
  const start = () => load().catch(e => console.warn('[crowd] unavailable, using simple movement', e));
  if (window.requestIdleCallback) requestIdleCallback(start, { timeout: 2000 }); else setTimeout(start, 700);
  }
})();
