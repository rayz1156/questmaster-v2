/**
 * Ujian sendiri tiket KZ-PQ: butiran peserta kuiz awam.
 *
 * Meliputi pengesahan input (e-mel, telefon) dan pelolosan CSV
 * (petikan, koma, baris baharu, cegah suntikan formula) yang dipakai oleh
 * laluan join Live, laluan start Solo dan laluan eksport CSV.
 *
 * Jalankan:  npx tsx scripts/selftest-kz-pq.ts
 *
 * Kenapa fail ini wujud: `npx tsc` dan `npm run build` tidak menyemak logik.
 * Sel CSV yang bermula dengan = + - @ dibuka sebagai formula oleh Excel, dan
 * pengesahan e-mel/telefon yang longgar membenarkan sampah masuk ke
 * qm_quiz_participants; kedua-duanya senyap salah.
 */
import { sahEmel, sahTelefon, escapeCsvSel, barisCsv, markahPeserta, whatsappPilihan } from '../src/lib/peserta-kuiz';

import { arenaSelesai } from '../src/lib/arena/modes';
import { wajibUuid } from '../src/lib/mcp/tambahan-tools';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) {
    pass++;
    console.log('PASS ' + name);
  } else {
    fail++;
    console.log('FAIL ' + name + ' :: ' + JSON.stringify(extra));
  }
}

const uuid = 'aabbccdd-0000-4000-8000-001122334455';
for (const kunci of ['quiz_id', 'template_id']) {
  check(`MCP: ${kunci} UUID diterima`, wajibUuid({ [kunci]: ` ${uuid} ` }, kunci) === uuid);
  for (const tidakSah of ['bukan-uuid', `${uuid}/tambahan`, `${uuid}?tambahan=1`]) {
    try {
      wajibUuid({ [kunci]: tidakSah }, kunci);
      check(`MCP: ${kunci} laluan tidak sah ditolak`, false);
    } catch (e) {
      check(`MCP: ${kunci} laluan tidak sah ditolak`, e instanceof Error && e.message.includes(kunci));
    }
  }
}

/* ===== Bahagian 1: pengesahan e-mel ===== */

check('emel: biasa diterima', sahEmel('Ali@gmail.com') === 'ali@gmail.com');
check('emel: ruang dihujung dibersihkan', sahEmel('  ali@gmail.com  ') === 'ali@gmail.com');
check('emel: huruf besar dinormalkan', sahEmel('ALI@GMAIL.COM') === 'ali@gmail.com');
check('emel: subdomain diterima', sahEmel('a.b@mail.utm.my') !== null);
check('emel: tanpa @ ditolak', sahEmel('ali.gmail.com') === null);
check('emel: tanpa domain titik ditolak', sahEmel('ali@localhost') === null);
check('emel: kosong ditolak', sahEmel('') === null);
check('emel: ruang dalam ditolak', sahEmel('ali mahmud@gmail.com') === null);
check('emel: bukan rentetan ditolak', sahEmel(null as unknown as string) === null);
check('emel: bukan rentetan nombor ditolak', sahEmel(42 as unknown as string) === null);

/* ===== Bahagian 2: pengesahan telefon (digit, +, ruang, sengkang, 8-20) ===== */

check('telefon: digit sahaja diterima', sahTelefon('0123456789') === '0123456789');
check('telefon: + dan sengkang diterima', sahTelefon('+60 12-345 6789') === '+60 12-345 6789');
check('telefon: 8 aksara (had bawah) diterima', sahTelefon('12345678') !== null);
check('telefon: 20 aksara (had atas) diterima', sahTelefon('+' + '1'.repeat(19)) !== null);
check('telefon: 7 aksara ditolak', sahTelefon('1234567') === null);
check('telefon: 21 aksara ditolak', sahTelefon('1'.repeat(21)) === null);
check('telefon: huruf ditolak', sahTelefon('012abc456') === null);
check('telefon: bintang ditolak', sahTelefon('012*45678') === null);
check('telefon: kosong ditolak', sahTelefon('') === null);
check('telefon: bukan rentetan ditolak', sahTelefon(undefined as unknown as string) === null);

for (const kosong of [undefined, null, '', '   ']) {
  check(`WhatsApp pilihan: ${JSON.stringify(kosong)} diterima`, whatsappPilihan(kosong) === null);
}
check('WhatsApp pilihan: nombor disimpan', whatsappPilihan('  +60123456789 ') === '+60123456789');
check('WhatsApp pilihan: teks salah ditolak', whatsappPilihan('012abc456') === false);
check('WhatsApp pilihan: jenis salah ditolak', whatsappPilihan(60123456789) === false);

/* ===== Bahagian 3: pelolosan CSV ===== */

check('csv: sel biasa tanpa ubah', escapeCsvSel('Ali') === 'Ali');
check('csv: koma dibungkus petikan', escapeCsvSel('Ali, bin Abu') === '"Ali, bin Abu"');
check('csv: petikan digandakan', escapeCsvSel('Dia kata "hai"') === '"Dia kata ""hai"""');
check('csv: baris baharu dibungkus', escapeCsvSel('baris1\nbaris2') === '"baris1\nbaris2"');
check('csv: CR dibungkus', escapeCsvSel('a\rb') === '"a\rb"');
check('csv: = formula diawali', escapeCsvSel('=SUM(A1)') === "'=SUM(A1)");
check('csv: + formula diawali', escapeCsvSel('+1+2') === "'+1+2");
check('csv: - formula diawali', escapeCsvSel('-2+3') === "'-2+3");
check('csv: @ formula diawali', escapeCsvSel('@x') === "'@x");
check('csv: ruang sebelum formula diawali', escapeCsvSel('  =1+1') === "'  =1+1");
check('csv: baris baharu di awal diawali dan dipetik', escapeCsvSel('\n=1+1') === "\"'\n=1+1\"");
check('csv: TAB diawali', escapeCsvSel('\tx') === "'\tx");
check('csv: nombor negatif biasa diawali', escapeCsvSel('-5') === "'-5");
check('csv: null jadi kosong', escapeCsvSel(null) === '');
check('csv: nombor kekal nombor', escapeCsvSel(1000) === '1000');
check('baris: gabungan sel dengan koma', barisCsv(['Ali', 'a@b.com', null, 'live', 'ABC234', 1000]) === 'Ali,a@b.com,,live,ABC234,1000');
check('baris: sel formula tidak merosakkan baris', barisCsv(['=cmd', 'x']) === '\'=cmd,x');

const tanpaMarkah = { qm_live_players: null, qm_solo_runs: null, qm_arena_players: null };
check('markah: tiada pemain', markahPeserta(tanpaMarkah) === null);
check('markah: Live sifar kekal sifar', markahPeserta({ ...tanpaMarkah, qm_live_players: { score: 0 } }) === 0);
check('markah: Solo', markahPeserta({ ...tanpaMarkah, qm_solo_runs: { score: 17 } }) === 17);
const pemainArena = { score: 75, qm_arena_sessions: { code: 'PQARE2' } };
const skorArena = markahPeserta({ ...tanpaMarkah, qm_arena_players: pemainArena });
check('csv: butiran dan markah Arena', barisCsv(['Nama Arena', 'arena@example.invalid', null, 'arena',
  pemainArena.qm_arena_sessions.code, skorArena]) === 'Nama Arena,arena@example.invalid,,arena,PQARE2,75');

const soalanArena = ['q1', 'q2'];
const dijawabArena = new Set(['q1', 'soalan-lama']);
check('Arena: jawapan lama tidak menamatkan permainan', !arenaSelesai('freestyle', soalanArena, (id) => dijawabArena.has(id)));
dijawabArena.add('q2');
for (const mod of ['freestyle', 'sequencing'] as const) {
  check(`Arena: ${mod} tamat apabila semua soalan dijawab`, arenaSelesai(mod, soalanArena, (id) => dijawabArena.has(id)));
}
for (const mod of ['round', 'team', 'coop'] as const) {
  check(`Arena: ${mod} menunggu hos`, !arenaSelesai(mod, soalanArena, (id) => dijawabArena.has(id)));
}
check('Arena: tiada soalan bukan permainan tamat', !arenaSelesai('sequencing', [], () => true));

/* ===== Ringkasan ===== */

console.log('');
console.log(`LULUS ${pass}, GAGAL ${fail}`);
if (fail > 0) process.exit(1);
