// Ujian logik: skrip pihak ketiga tidak disuntik dalam aliran LTI.
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { SKRIP_TANDA_LTI } from '../src/lib/lti/skripPihakKetiga';

function muat(pathname: string, stor: Map<string, string>, rosak = false) {
  const disuntik: string[] = [];
  const window: { __kzLti?: boolean } = {};
  runInNewContext(SKRIP_TANDA_LTI, {
    window, location: { pathname },
    sessionStorage: {
      getItem: (k: string) => { if (rosak) throw new Error('disekat'); return stor.get(k) ?? null; },
      setItem: (k: string, v: string) => { if (rosak) throw new Error('disekat'); stor.set(k, v); },
    },
    document: {
      createElement: () => ({ src: '', async: false }),
      head: { appendChild: (s: { src: string }) => disuntik.push(new URL(s.src).host) },
    },
  });
  return { lti: window.__kzLti, disuntik };
}

const biasa = new Map<string, string>();
for (const laluan of ['/', '/solo/ABC234', '/ltix', '/blog/lti/x']) {
  assert.deepEqual(muat(laluan, biasa), { lti: false, disuntik: ['app.visitortracking.com'] }, laluan);
}
const tab = new Map<string, string>();
for (const laluan of ['/lti/masuk', '/lti/sudah-lulus', '/lti/pilih', '/solo/ABC234', '/educator/live/x', '/']) {
  assert.deepEqual(muat(laluan, tab), { lti: true, disuntik: [] }, laluan);
}
// Storan disekat: halaman /lti/* masih bersih.
assert.deepEqual(muat('/lti/masuk', new Map(), true), { lti: true, disuntik: [] });
assert.deepEqual(muat('/', new Map(), true), { lti: false, disuntik: ['app.visitortracking.com'] });
// Laluan transkrip membawa token: penjejak luar tidak disuntik, tetapi bukan tab LTI.
assert.deepEqual(muat('/transkrip/abc', new Map()), { lti: false, disuntik: [] });
console.log('LULUS: skrip pihak ketiga tidak disuntik dalam aliran LTI.');
