// Uji namaKursusPaparan SELEPAS pemampat SWC Next.js, seperti di pelayan.
// Jalankan: node scripts/selftest-emel-mampat.js
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const swc = require('next/dist/build/swc');

(async () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/lib/kajian-solo-emel.ts'), 'utf8');
  const potong = src.slice(src.indexOf('export function buangKodKelas'), src.indexOf('type Isi ='));
  const js = ts.transpileModule(potong, { compilerOptions: { target: 'ES2020', module: 'CommonJS' } }).outputText;
  await swc.loadBindings();
  const { code } = await swc.minify(js, { compress: true, mangle: true });
  const modul = { exports: {} };
  new Function('exports', code)(modul.exports);
  let gagal = 0;
  for (const [asal, jangka] of [
    ['Group A A261 DEI3033 Artificial Intelligence', 'Artificial Intelligence'],
    ['Group B A261 DEI3033 Artificial Intelligence', 'Artificial Intelligence'],
    ['Modul PAIC-M04: Automasi Aliran Kerja AI dan AI Agentik', 'Automasi Aliran Kerja AI dan AI Agentik'],
    ['A251 DEI 3033 AI', 'AI'],
    ['Kursus Literasi AI dan Smart Prompting LPP 2026', 'Literasi AI dan Smart Prompting LPP 2026'],
  ]) {
    const dapat = modul.exports.namaKursusPaparan(asal);
    if (dapat !== jangka) gagal++;
    console.log(dapat === jangka ? '  ok  ' : '  GAGAL  ', asal, '->', dapat);
  }
  process.exit(gagal ? 1 : 0);
})();
