import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve('dist-standalone');
const src = path.join(distDir, 'index.html');
const destDual = path.join(distDir, 'CourtEdge-DualSport.html');
const destLegacy = path.join(distDir, 'CourtEdge-League174724.html');

if (!fs.existsSync(src)) {
  console.error('Standalone build output not found at', src);
  process.exit(1);
}

fs.copyFileSync(src, destDual);
fs.copyFileSync(src, destLegacy);
const sizeKb = (fs.statSync(destDual).size / 1024).toFixed(1);
console.log(`Standalone Dual-Sport HTML ready: ${destDual} (${sizeKb} KB)`);
