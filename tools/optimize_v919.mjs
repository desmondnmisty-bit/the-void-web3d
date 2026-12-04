// v9.19: web-optimises the Dec 3 Godot models (enemies, fused gods, scenery, Orc Dagger) WITHOUT changing how they look:
// same geometry (no decimation, no quantisation), same texture resolution, textures re-encoded to WebP q92, unused data pruned.
// The main game's loader has no meshopt / draco decoder, so geometry stays plain.  Usage: node tools/optimize_v919.mjs <godot models dir> <out dir> [names...]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { textureCompress, prune, dedup } from '@gltf-transform/functions';
import sharp from 'sharp';
import fs from 'fs'; import path from 'path';
const [src, dst, ...names] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
fs.mkdirSync(dst, { recursive: true });
let tin = 0, tout = 0;
for (const n of names) {
  const inp = path.join(src, n + '.glb');
  const doc = await io.read(inp);
  const sizes = doc.getRoot().listTextures().map((t) => (t.getSize() || []).join('x'));
  await doc.transform(prune(), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 92 }));
  const out = path.join(dst, n + '.glb'); await io.write(out, doc);
  const a = fs.statSync(inp).size, b = fs.statSync(out).size; tin += a; tout += b;
  const tris = doc.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((q, p) => q + (p.getIndices() ? p.getIndices().getCount() / 3 : p.getAttribute('POSITION').getCount() / 3), 0), 0);
  console.log(n.padEnd(26), (a / 1024).toFixed(0).padStart(6), 'KB ->', (b / 1024).toFixed(0).padStart(6), 'KB', 'tris', tris, 'tex', sizes.join(','));
}
console.log('total', (tin / 1048576).toFixed(1), 'MB ->', (tout / 1048576).toFixed(1), 'MB');
