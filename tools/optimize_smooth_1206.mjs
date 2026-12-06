// 1206: re-exports the smoothed Godot characters for the web WITHOUT decimation.
//  main models : plain geometry (the main loader has no meshopt), WebP q92, textures capped to what the web build already shipped
//  battle models: meshopt with 12-bit normals (was 8), WebP q88 at 2048 (was 1024 q85)
// Usage: node tools/optimize_smooth_1206.mjs <staged dir> <current web models dir> <out main dir> <out battle dir>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { textureCompress, prune, dedup, meshopt, resample } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs'; import path from 'path';
const [staged, webDir, outMain, outBattle] = process.argv.slice(2);
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
fs.mkdirSync(outMain, { recursive: true }); fs.mkdirSync(outBattle, { recursive: true });
const BATTLE = new Set(['frostfire_colossus', 'frostfire_titan', 'infernal_harpwarden', 'neon_abyss_queen', 'ice_sprite', 'ice_warrior']);
const MAIN_ONLY_SKIP = new Set(['frostfire_colossus', 'frostfire_titan', 'infernal_harpwarden', 'neon_abyss_queen']);
// some Godot GLBs label a JPEG as image/png (void_orc*); fix the mime in memory so sizes read correctly
function fixMime(doc) { for (const t of doc.getRoot().listTextures()) { const b = t.getImage(); if (b && b[0] === 0xff && b[1] === 0xd8) t.setMimeType('image/jpeg'); } }
const kb = (p) => (fs.statSync(p).size / 1024).toFixed(0).padStart(6) + ' KB';
async function maxTex(p) { const d = await io.read(p); return Math.max(0, ...d.getRoot().listTextures().map((t) => Math.max(...(t.getSize() || [0])))); }
for (const f of fs.readdirSync(staged).filter((x) => x.endsWith('.glb')).sort()) {
  const n = f.slice(0, -4);
  const inp = path.join(staged, f);
  if (!MAIN_ONLY_SKIP.has(n)) {
    const cur = path.join(webDir, f);
    const cap = fs.existsSync(cur) ? await maxTex(cur) : 1024;
    const doc = await io.read(inp); fixMime(doc);
    for (const t of doc.getRoot().listTextures()) { /* sized via textureCompress.resize below */ }
    const big = Math.max(0, ...doc.getRoot().listTextures().map((t) => Math.max(...(t.getSize() || [0]))));
    const steps = [prune(), dedup()];
    const sizes0 = doc.getRoot().listTextures().map((t) => t.getSize());
    if (sizes0.some((z) => !z || !z[0])) { console.log('  (texture size unreadable, not resizing)'); steps.push(textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 92, resize: undefined })); }
    else if (cap && big > cap) steps.push(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [cap, cap], quality: 92 }));
    else steps.push(textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 92 }));
    await doc.transform(...steps);
    const out = path.join(outMain, f); await io.write(out, doc);
    console.log('main  ', n.padEnd(26), 'cap', String(cap).padStart(4), kb(cur.replace(/$/, '')) .replace(/.*/, fs.existsSync(cur) ? kb(cur) : '   n/a'), '->', kb(out));
  }
  if (BATTLE.has(n)) {
    const doc = await io.read(inp); fixMime(doc);
    const big = Math.max(0, ...doc.getRoot().listTextures().map((t) => Math.max(...(t.getSize() || [0]))));
    const cap = Math.min(2048, big);
    await doc.transform(prune(), dedup(),
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [cap, cap], quality: 88 }),
      resample(),
      meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 12, quantizeTexcoord: 14 }));
    const out = path.join(outBattle, f); await io.write(out, doc);
    console.log('battle', n.padEnd(26), 'cap', String(cap).padStart(4), kb(path.join('site/models/battle', f)), '->', kb(out));
  }
}
