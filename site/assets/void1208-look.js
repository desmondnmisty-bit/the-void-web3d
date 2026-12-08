// The Void web v9.20 (Dec 8, 2026): character highlight shoulder.
// Misty, about the archer in Frostreach: "Why the fuck does she look like that". Root cause: the overworld bloom
// (UnrealBloomPass threshold 0.88) catches any near-white character surface lit by the 1.9 sun + hemisphere + env
// (her silver hair and pale armour reach 2-3x the threshold), so the upper body dissolved into a white bloom blob.
// Godot's glow (HDR threshold 1.15 with its own light energies) never blew her out. Fix: every character material
// the game's model loader makes (heroes, enemies, bosses, gods) gets a soft luminance shoulder on its *lit* colour
// (diffuse + specular) that eases highlights in below the bloom threshold. Emissive (eye glows, veins, hit flash,
// fused-boss tint, charge glow) is added after the shoulder, so intentional glows still bloom. World props are untouched.
(function () {
  const KNEE = 0.55, CEIL = 0.84; // luminance where the shoulder starts / its asymptote (bloom threshold 0.88)
  const CHUNK = 'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;';
  const CAPPED = `vec3 tvLit = totalDiffuse + totalSpecular;
    float tvLum = dot(tvLit, vec3(0.2126, 0.7152, 0.0722));
    if (tvLum > ${KNEE.toFixed(3)}) { float tvN = ${KNEE.toFixed(3)} + ${(CEIL - KNEE).toFixed(3)} * (1.0 - exp(-(tvLum - ${KNEE.toFixed(3)}) / ${(CEIL - KNEE).toFixed(3)})); tvLit *= tvN / tvLum; }
    vec3 outgoingLight = tvLit + totalEmissiveRadiance;`;
  window.__tvLook = { knee: KNEE, ceil: CEIL, patched: 0 };
  window.__tvCharMat = function (m) {
    if (!m || !m.isMeshStandardMaterial || (m.userData && m.userData.tvShoulder)) return;
    m.userData.tvShoulder = true;
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      if (sh.fragmentShader.includes(CHUNK)) sh.fragmentShader = sh.fragmentShader.replace(CHUNK, CAPPED);
    };
    const key = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
    m.customProgramCacheKey = function () { return (key ? key() : '') + '|tvShoulder'; };
    m.needsUpdate = true;
    window.__tvLook.patched++;
  };
})();
