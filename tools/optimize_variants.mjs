// Web-optimises the Godot VariantDef models for the main game's loader (no meshopt / draco decoder there):
// 1024 WebP textures, pruned, plain geometry.  Usage: node tools/optimize_variants.mjs [godot models dir] [out dir]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { textureCompress, prune, dedup, resample } from '@gltf-transform/functions';
import sharp from 'sharp';
import fs from 'fs'; import path from 'path';
const [src, dst] = [process.argv[2] || '/workspace/void_godot_egc11/assets/models', process.argv[3] || 'site/models'];
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const n of ['ice_sprite', 'ice_warrior', 'treehouse']) {
  const doc = await io.read(path.join(src, n + '.glb'));
  await doc.transform(prune(), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 85 }), resample());
  const out = path.join(dst, n + '.glb'); await io.write(out, doc);
  console.log(n.padEnd(14), (fs.statSync(path.join(src, n + '.glb')).size / 1024).toFixed(0), 'KB ->', (fs.statSync(out).size / 1024).toFixed(0), 'KB');
}
