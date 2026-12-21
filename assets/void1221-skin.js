// Dark Logic Studios — The Void web v12.21: hero skin finish (Dec 21).
// Why: the Tripo hero GLBs ship a metal/roughness map with a glossy green channel (roughness ~0.35 on average) and a
// baked normal map, so under the scene lights the Orc and the Elf (Archer) look like wet plastic with ridged,
// shiny skin. What: once per hero model, every lit mesh gets a matte finish: roughness 0.86, no roughness / metalness
// map, metalness 0.04, a softer normal map. Emissive parts (eyes, runes, glow) are left alone.
// Tune live: window.TVskin.set({rough, metal, normal}) re-applies to the current hero. ?skin=off disables it.
(() => {
 'use strict';
 if (/[?&]skin=off\b/.test(location.search)) return;
 const P = { rough: 0.86, metal: 0.04, normal: 0.35 };
 const done = new WeakSet();
 function patch(root, force) {
  root.traverse((o) => {
   if (!o.isMesh || !o.material) return;
   const list = Array.isArray(o.material) ? o.material : [o.material];
   for (const m of list) {
    if (!m || !('roughness' in m) || (done.has(m) && !force)) continue;
    done.add(m);
    if (m.emissiveIntensity > 0.01 && m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.05) continue;
    m.roughnessMap = null;
    m.metalnessMap = null;
    m.roughness = P.rough;
    m.metalness = P.metal;
    if (m.normalScale && m.normalMap) m.normalScale.set(P.normal, P.normal);
    if ('envMapIntensity' in m) m.envMapIntensity = 0.35;
    m.needsUpdate = true;
   }
  });
 }
 let last = null;
 const tick = () => {
  const h = window.__voidHero;
  if (h && h.root && h.root !== last) { last = h.root; patch(h.root, false); }
 };
 setInterval(tick, 400);
 window.TVskin = { set(o) { Object.assign(P, o || {}); if (last) patch(last, true); return P; }, params: P };
})();
