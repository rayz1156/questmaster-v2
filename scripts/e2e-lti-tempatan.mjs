// KZ-LTI-I2: ujian hujung ke hujung pada Moodle dan Supabase Docker TEMPATAN sahaja.
// Meniru pelayar (borang LTI, sesi Kuizen, lumba solo, portfolio) tanpa pakej tambahan.
// Token, kod serahan dan id_token tidak pernah dicetak.
//
// Guna: node scripts/e2e-lti-tempatan.mjs <arahan>
//   lancar <pengguna-moodle> <cmid> [<kod-solo> <bil-betul>]
//   solo <pengguna> <kod-solo> <bil-betul>         (log masuk terus ke Kuizen)
//   portfolio-hantar <pengguna-moodle> <cmid>      (lancar, kemudian hantar)
//   portfolio-nilai <markah>                       (pendidik nilai satu-satunya hantaran menunggu)
//   tandatangan <pengguna-moodle> <cmid>           (tandatangan rosak)
//   ulang <pengguna-moodle> <cmid>                 (id_token dan state diulang, nonce lama)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const MOODLE = 'http://localhost:18080';
const KUIZEN = 'http://localhost:13000';
const SB = 'http://127.0.0.1:55431';
// Kata laluan fixture akaun ujian, sama seperti docs/lti/seed-ujian.sql.
const LALUAN = 'Kuizen-Ujian-2026!';
const KELAS_MC = '00000000-0000-4000-8000-000000000202';
const HUNT_PF1 = '00000000-0000-4000-8000-000000000501';

const fail = process.env.LTI_UJIAN_VARS
  ?? join(process.env.LOCALAPPDATA ?? '', 'Kuizen-LTI-I1', 'sb', 'supabase-ujian.vars');
const anon = readFileSync(fail, 'utf8').split(/\r?\n/)
  .find(b => b.startsWith('NEXT_PUBLIC_SUPABASE_ANON_KEY='))?.split('=').slice(1).join('=').replace(/"/g, '');
if (!anon) throw new Error('Kunci anon ujian tidak ditemui.');

let kukiKuizen = 0;

function nyahkod(s) {
  return s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
const teks = html => nyahkod(html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' '))
  .replace(/\s+/g, ' ').trim().slice(0, 160);

function borangLti(html) {
  for (const [, atribut, isi] of html.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)) {
    const action = atribut.match(/action="([^"]*)"/)?.[1];
    const medan = {};
    for (const [input] of isi.matchAll(/<input\b[^>]*>/g)) {
      const nama = input.match(/name="([^"]*)"/)?.[1];
      if (nama) medan[nyahkod(nama)] = nyahkod(input.match(/value="([^"]*)"/)?.[1] ?? '');
    }
    if (action && ['iss', 'id_token', 'state', 'error'].some(k => k in medan)) {
      return { url: nyahkod(action), medan };
    }
  }
}

async function hantar(jar, url, medan) {
  const u = new URL(url);
  if (![MOODLE, KUIZEN].includes(u.origin)) throw new Error(`Asal luar disekat: ${u.origin}`);
  const headers = {};
  // Kuki hanya untuk Moodle. Kuizen mesti berfungsi tanpa kuki.
  if (u.origin === MOODLE && jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
  if (medan) headers['content-type'] = 'application/x-www-form-urlencoded';
  const res = await fetch(u, {
    method: medan ? 'POST' : 'GET', headers, redirect: 'manual',
    body: medan ? new URLSearchParams(medan) : undefined,
  });
  const kuki = res.headers.getSetCookie();
  if (u.origin === KUIZEN) kukiKuizen += kuki.length;
  else for (const k of kuki) {
    const [nama, ...nilai] = k.split(';')[0].split('=');
    jar.set(nama, nilai.join('='));
  }
  return res;
}

async function masukMoodle(pengguna) {
  const jar = new Map();
  const borang = await (await hantar(jar, `${MOODLE}/login/index.php`)).text();
  const logintoken = borang.match(/name="logintoken" value="([^"]+)"/)?.[1];
  let res = await hantar(jar, `${MOODLE}/login/index.php`, { username: pengguna, password: LALUAN, logintoken });
  for (let i = 0; i < 5 && res.status >= 300 && res.status < 400; i++) {
    res = await hantar(jar, new URL(res.headers.get('location'), MOODLE));
  }
  if (res.url.includes('/login/index.php') && !res.url.includes('testsession')) {
    throw new Error(`Log masuk Moodle gagal: ${pengguna}`);
  }
  return jar;
}

// Jalan rantaian OIDC sehingga borang ke /lti/launch sedia, tanpa menghantarnya.
async function sediaLaunch(jar, cmid) {
  let url = `${MOODLE}/mod/lti/launch.php?id=${cmid}`;
  let medan;
  for (let i = 0; i < 10; i++) {
    if (url.startsWith(`${KUIZEN}/lti/launch`)) return { url, medan };
    const res = await hantar(jar, url, medan);
    if (res.status >= 300 && res.status < 400) {
      url = String(new URL(res.headers.get('location'), url));
      medan = undefined;
      continue;
    }
    const html = await res.text();
    const borang = borangLti(html);
    if (!borang) throw new Error(`HTTP ${res.status} ${new URL(url).pathname}: ${teks(html)}`);
    ({ url, medan } = borang);
  }
  throw new Error('Rantaian pelancaran terlalu panjang.');
}

async function hantarLaunch(sedia) {
  const res = await hantar(new Map(), sedia.url, sedia.medan);
  const lokasi = res.headers.get('location') ?? '';
  const hash = new URLSearchParams(lokasi.split('#')[1] ?? '');
  return {
    status: res.status, kod: hash.get('kod'), lulus: hash.get('lulus'),
    mesej: res.status === 303 ? '' : teks(await res.text()),
  };
}

async function api(laluan, badan, token, tambahan = {}) {
  const headers = { 'content-type': 'application/json', ...tambahan };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${KUIZEN}${laluan}`, {
    method: badan === undefined ? 'GET' : 'POST', headers,
    body: badan === undefined ? undefined : JSON.stringify(badan),
  });
  kukiKuizen += res.headers.getSetCookie().length;
  return { status: res.status, data: await res.json().catch(() => null) };
}

async function auth(laluan, badan) {
  const res = await fetch(`${SB}/auth/v1/${laluan}`, {
    method: 'POST', headers: { apikey: anon, 'content-type': 'application/json' }, body: JSON.stringify(badan),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Auth ${res.status}: ${data.error_code ?? data.msg}`);
  return data;
}

const masukKuizen = async pengguna => (await auth('token?grant_type=password', {
  email: `${pengguna}@kuizen.invalid`, password: LALUAN,
})).access_token;

async function lancar(pengguna, cmid) {
  const jar = await masukMoodle(pengguna);
  const r = await hantarLaunch(await sediaLaunch(jar, cmid));
  console.log(`POST /lti/launch -> ${r.status}${r.kod ? ' /lti/masuk#kod=(disorok)' : ''}${r.lulus ? `&lulus=${r.lulus}` : ''} ${r.mesej}`);
  if (!r.kod) return {};
  const serahan = await api('/api/lti/serahan', { kod: r.kod, semasa: null });
  console.log(`POST /api/lti/serahan -> ${serahan.status}, destinasi ${serahan.data?.destinasi}, nama ${serahan.data?.nama}`);
  const semula = await api('/api/lti/serahan', { kod: r.kod, semasa: null });
  console.log(`Kod serahan sama kali kedua -> ${semula.status} ${semula.data?.error}`);
  if (serahan.status !== 200) return {};
  const sesi = await auth('verify', { type: 'magiclink', token_hash: serahan.data.hashedToken });
  return { token: sesi.access_token, destinasi: serahan.data.destinasi };
}

async function solo(token, kodSolo, bilBetul) {
  const mula = await api(`/api/solo/${kodSolo}/start`, { nickname: 'Peserta' }, token);
  if (mula.status !== 200) throw new Error(`solo start ${mula.status} ${JSON.stringify(mula.data)}`);
  const { runToken } = mula.data;
  for (let i = 0; i < 40; i++) {
    const s = await api(`/api/solo/${kodSolo}/next`, { runToken }, token);
    if (s.data?.done) break;
    const [, a, b] = s.data.prompt.match(/(\d+) \+ (\d+)/);
    const betul = s.data.options.find(o => o.text === String(Number(a) + Number(b)));
    const pilih = i < bilBetul ? betul : s.data.options.find(o => o.key !== betul.key);
    await api(`/api/solo/${kodSolo}/answer`, { runToken, questionId: s.data.questionId, choice: pilih.key }, token);
  }
  const tamat = await api(`/api/solo/${kodSolo}/finish`, { runToken }, token);
  console.log(`Solo ${kodSolo} tamat -> ${tamat.status}, betul ${tamat.data?.correct}, salah ${tamat.data?.wrong}`);
}

const [arahan, a, b, c, d] = process.argv.slice(2);
console.log(`[${new Date().toISOString()}] ${process.argv.slice(2).join(' ')}`);

if (arahan === 'lancar') {
  const sesi = await lancar(a, b);
  if (c && sesi.token) await solo(sesi.token, c, Number(d));
} else if (arahan === 'solo') {
  await solo(await masukKuizen(a), b, Number(c));
} else if (arahan === 'portfolio-hantar') {
  const sesi = await lancar(a, b);
  const r = await api(`/api/portfolio/${HUNT_PF1}/${KELAS_MC}`, { teks: 'Bukti ujian portfolio.' }, sesi.token);
  console.log(`Hantar portfolio -> ${r.status}, status ${r.data?.submission?.status ?? JSON.stringify(r.data)}`);
} else if (arahan === 'portfolio-nilai') {
  const token = await masukKuizen('pendidik');
  const asas = `/api/portfolio/${HUNT_PF1}/${KELAS_MC}`;
  const senarai = await api(asas, undefined, token);
  const semua = Array.isArray(senarai.data) ? senarai.data : Object.values(senarai.data ?? {}).find(Array.isArray) ?? [];
  const menunggu = semua.map(x => x.submission ?? x).filter(x => x.status === 'in_review');
  if (menunggu.length !== 1) throw new Error(`Jangka satu hantaran menunggu, ada ${menunggu.length} (HTTP ${senarai.status}).`);
  const [s] = menunggu;
  const r = await api(`${asas}/${s.id}`, { action: 'grade', score: Number(a), versi: s.versi }, token);
  console.log(`Nilai ${a} -> ${r.status}, status ${r.data?.submission?.status ?? JSON.stringify(r.data)}`);
} else if (arahan === 'tandatangan') {
  const sedia = await sediaLaunch(await masukMoodle(a), b);
  const [h, p, t] = sedia.medan.id_token.split('.');
  const rosak = `${h}.${p}.${t.slice(0, 10)}${t[10] === 'A' ? 'B' : 'A'}${t.slice(11)}`;
  const r = await hantarLaunch({ url: sedia.url, medan: { ...sedia.medan, id_token: rosak } });
  console.log(`Tandatangan rosak -> ${r.status} ${r.mesej}, kod serahan: ${r.kod ? 'ADA' : 'tiada'}`);
} else if (arahan === 'ulang') {
  const jar = await masukMoodle(a);
  const pertama = await sediaLaunch(jar, b);
  const r1 = await hantarLaunch(pertama);
  console.log(`Asal -> ${r1.status} ${r1.mesej}`);
  const r2 = await hantarLaunch(pertama);
  console.log(`id_token dan state sama diulang -> ${r2.status} ${r2.mesej}, kod serahan: ${r2.kod ? 'ADA' : 'tiada'}`);
  const baharu = await sediaLaunch(jar, b);
  const r3 = await hantarLaunch({ url: baharu.url, medan: { ...baharu.medan, id_token: pertama.medan.id_token } });
  console.log(`id_token lama (nonce digunakan) dengan state baharu -> ${r3.status} ${r3.mesej}, kod serahan: ${r3.kod ? 'ADA' : 'tiada'}`);
} else {
  console.log('Arahan tidak dikenali.');
  process.exitCode = 2;
}
console.log(`Set-Cookie daripada Kuizen: ${kukiKuizen}`);
