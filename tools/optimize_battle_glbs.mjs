// Web-optimises the battle GLBs from the Godot project (no new art, no credits): textures 2048 -> 1024 WebP (q85),
// meshopt-compressed geometry, unused data pruned. Also writes frostfire_titan_clips.glb: the Titan's skeleton + animations
// with every mesh / skin / texture removed, which the other three Meshy bosses borrow clips from (same mixamorig bone names).
// Usage: node tools/optimize_battle_glbs.mjs <godot assets/models dir> <out dir>
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { textureCompress, prune, dedup, meshopt, resample, flatten } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const [src, dst] = [process.argv[2] || '/workspace/void_godot_egc11/assets/models', process.argv[3] || 'site/models/battle'];
fs.mkdirSync(dst, { recursive: true });
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const kb = (p) => (fs.statSync(p).size / 1024).toFixed(0) + ' KB';

async function optimise(name, outName = name) {
  const doc = await io.read(path.join(src, name + '.glb'));
  await doc.transform(prune(), dedup(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 85 }),
    resample(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = path.join(dst, outName + '.glb'); await io.write(out, doc);
  console.log(outName.padEnd(26), (fs.statSync(path.join(src, name + '.glb')).size / 1024).toFixed(0).padStart(7), 'KB ->', kb(out));
}

for (const n of ['frostfire_colossus', 'frostfire_titan', 'infernal_harpwarden', 'neon_abyss_queen', 'ice_sprite']) await optimise(n);

// animation-only donor
{
  const doc = await io.read(path.join(src, 'frostfire_titan.glb'));
  for (const node of doc.getRoot().listNodes()) { node.setMesh(null); node.setSkin(null); }
  for (const m of doc.getRoot().listMeshes()) m.dispose();
  for (const s of doc.getRoot().listSkins()) s.dispose();
  // keep only the clips the other bosses borrow, and (like Godot ModelRig.borrow_clips) only the Hips translation
  const KEEP = new Set(['Idle', 'Combat_Stance', 'Charged_Upward_Slash', 'Charged_Spell_Cast', 'Charged_Spell_Cast_1', 'Kneel_on_One_Knee_and_Stand']);
  for (const a of doc.getRoot().listAnimations()) {
    if (!KEEP.has(a.getName())) { for (const c of a.listChannels()) c.dispose(); for (const sm of a.listSamplers()) sm.dispose(); a.dispose(); continue; }
    for (const c of a.listChannels()) if (c.getTargetPath() === 'translation' && c.getTargetNode().getName() !== 'mixamorig_Hips') c.dispose();
  }
  await doc.transform(prune({ keepLeaves: true }), resample());
  const out = path.join(dst, 'frostfire_titan_clips.glb'); await io.write(out, doc);
  console.log('frostfire_titan_clips'.padEnd(26), '->', kb(out));
}
