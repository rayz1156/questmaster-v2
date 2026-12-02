/**
 * Ujian sendiri KZ-056 (pengumuman kelas) yang tidak menyentuh pangkalan
 * data dan tidak menggunakan rangkaian.
 *
 * Jalankan:  npx tsx scripts/selftest-kz056.ts
 *
 * Bahagian 1: pecahPautan (pautan dirender tanpa dangerouslySetInnerHTML,
 * jadi pemecahan ini mesti betul: URL http(s) sahaja, tanda baca hujung
 * ayat tidak ditelan, skema berbahaya kekal teks).
 * Bahagian 2: semakan statik migrasi 0088 (RLS dan empat dasar wujud).
 *
 * src/lib/pengumuman.ts mengimport klien pelayar yang membaca pemboleh
 * ubah persekitaran NEXT_PUBLIC_SUPABASE_URL; nilai olok-olok diberi
 * sebelum import supaya klien boleh dibina tanpa .env.local. Tiada
 * panggilan rangkaian dibuat oleh ujian ini.
 */
import { readFileSync } from 'node:fs';

process.env.NEXT_PUBLIC_SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost:54321';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'kunci-anon-olok';

let pass = 0;
let fail = 0;
function check(nama: string, cond: boolean, extra?: unknown) {
  if (cond) {
    pass++;
    console.log('PASS ' + nama);
  } else {
    fail++;
    console.log('FAIL ' + nama + ' :: ' + JSON.stringify(extra));
  }
}

async function main(): Promise<void> {
  const { pecahPautan } = await import('../src/lib/pengumuman');

  /* ===== Bahagian 1: pecahPautan ===== */

const jenis = (teks: string) => pecahPautan(teks).map((s) => s.jenis).join('|');

check('teks biasa kekal satu segmen teks',
  JSON.stringify(pecahPautan('Tiada pautan di sini.')) ===
    JSON.stringify([{ jenis: 'teks', nilai: 'Tiada pautan di sini.' }]),
  pecahPautan('Tiada pautan di sini.'));

check('teks kosong memulangkan senarai kosong',
  pecahPautan('').length === 0 && pecahPautan('').length === 0);

const satu = pecahPautan('Lihat https://kuizen.fun');
check('satu URL menjadi segmen pautan',
  satu.length === 2 &&
    satu[0]?.jenis === 'teks' && satu[0]?.nilai === 'Lihat ' &&
    satu[1]?.jenis === 'pautan' && satu[1]?.nilai === 'https://kuizen.fun',
  satu);

const dua = pecahPautan('A: https://a.com lalu B: https://b.com/jalan?q=1');
check('dua URL dalam satu ayat',
  jenis('A: https://a.com lalu B: https://b.com/jalan?q=1') === 'teks|pautan|teks|pautan' &&
    dua[1]?.nilai === 'https://a.com' &&
    dua[3]?.nilai === 'https://b.com/jalan?q=1',
  dua);

const noktah = pecahPautan('Sila lawat https://kuizen.fun.');
check('URL di hujung ayat tidak menelan noktah',
  noktah.length === 3 &&
    noktah[1]?.jenis === 'pautan' && noktah[1]?.nilai === 'https://kuizen.fun' &&
    noktah[2]?.jenis === 'teks' && noktah[2]?.nilai === '.',
  noktah);

const kurung = pecahPautan('Rujuk (https://contoh.com/x); baik.');
check('tanda baca selepas URL kembali sebagai teks',
  kurung[1]?.nilai === 'https://contoh.com/x' &&
    kurung[2]?.jenis === 'teks' && kurung[2]?.nilai === ');' &&
    kurung[3]?.jenis === 'teks' && kurung[3]?.nilai === ' baik.',
  kurung);

check('javascript: TIDAK menjadi pautan',
  pecahPautan('javascript:alert(1) bahaya').every((s) => s.jenis === 'teks'),
  pecahPautan('javascript:alert(1) bahaya'));

check('data: TIDAK menjadi pautan',
  pecahPautan('data:text/html,hi').every((s) => s.jenis === 'teks'));

const skrip = pecahPautan('<script>bad()</script> dan https://ok.com');
check('<script> kekal sebagai teks dan tidak dipecah',
  skrip[0]?.jenis === 'teks' && skrip[0]?.nilai === '<script>bad()</script> dan ' &&
    skrip[1]?.jenis === 'pautan' && skrip[1]?.nilai === 'https://ok.com',
  skrip);

check('gabungan segmen boleh disambung semula menjadi teks asal',
  ['Tiada pautan.', 'A https://a.com dan https://b.com.',
   'Hujung https://hujung.com/.', ''].every((teks) =>
    pecahPautan(teks).map((s) => s.nilai).join('') === teks));

/* ===== Bahagian 2: semakan statik migrasi 0088 ===== */

const sql = readFileSync(
  new URL('../supabase/migrations/0088_pengumuman_kelas.sql', import.meta.url),
  'utf8',
);

check('0088: jadual qm_class_announcements diiktiraf',
  /create table if not exists public\.qm_class_announcements/i.test(sql));

check('0088: RLS dihidupkan',
  /alter table public\.qm_class_announcements enable row level security/i.test(sql));

const dasar = sql.match(/create policy \w+ on public\.qm_class_announcements/gi) ?? [];
check('0088: empat dasar RLS (select, insert, update, delete)',
  dasar.length === 4,
  dasar);
check('0088: dasar select menyebut qm_is_class_member',
  /create policy qm_ca_select[\s\S]*?qm_is_class_member\(class_id\)/i.test(sql));
check('0088: dasar insert menghendaki author_id = auth.uid()',
  /create policy qm_ca_insert[\s\S]*?author_id = auth\.uid\(\)/i.test(sql));
check('0088: tiada COMMIT dalam fail migrasi',
  !/^\s*commit\b/im.test(sql));
check('0088: anon dibatalkan aksesnya',
  /revoke all on public\.qm_class_announcements from anon/i.test(sql));
check('0088: pencetus before update mengekalkan class_id',
  /before update on public\.qm_class_announcements/i.test(sql) &&
    /new\.class_id\s*:=\s*old\.class_id/i.test(sql));
check('0088: notify pgrst reload schema',
  /notify pgrst, 'reload schema'/i.test(sql));

  console.log('\nPASS=' + pass + ' FAIL=' + fail);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((ralat) => {
  console.error('RALAT berjalan ujian: ' + String(ralat));
  process.exit(1);
});
