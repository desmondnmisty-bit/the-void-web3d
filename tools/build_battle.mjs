// Bundles battle_src/ (three.js 0.187 + engine + stage + HUD) into site/battle/battle.js (lazy-loaded ES module).
// Usage: node tools/build_battle.mjs [--dev]
import { build } from 'esbuild';
import { statSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const dev = process.argv.includes('--dev');
mkdirSync('site/battle', { recursive: true });
await build({
  entryPoints: ['battle_src/index.js'], bundle: true, format: 'esm', target: 'es2020', outfile: 'site/battle/battle.js',
  minify: !dev, sourcemap: false, legalComments: 'none', logLevel: 'info',
  banner: { js: '/* The Void v9.15 turn-based battle (Dark Logic Studios). three.js r187 (MIT) is bundled. Source: battle_src/. */' },
});
const f = 'site/battle/battle.js';
console.log(`battle.js ${(statSync(f).size / 1024).toFixed(0)} KB, gzip ${(gzipSync(readFileSync(f)).length / 1024).toFixed(0)} KB`);
