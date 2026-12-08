import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { janaPdf } from '../src/lib/transkrip/janaPdf';
import type { DataTranskrip } from '../src/lib/transkrip/jenis';

const keluar = resolve(process.argv[2] ?? 'C:/Users/Hariz/hermes-briefs/kuizen/kz-trk');
const asas: DataTranskrip = {
  participantName: 'Peserta Ujian 1',
  courseName: 'Kursus Contoh Kemahiran AI',
  courseDate: '2026-12-08',
  organizer: 'Penganjur Contoh',
  instructors: ['Pengajar Contoh A', 'Pengajar Contoh B'],
  frameworkName: 'PINTAR-AI',
  reference: 'PINTAR-AI Pedagogy (MyIPO Copyright LY2026W00108)',
  lang: 'ms',
  skills: [
    { level: 1, levelName: 'Pengguna', label: 'Semak ketepatan maklumat', pct: 90, achieved: true },
    { level: 1, levelName: 'Pengguna', label: 'Tulis arahan untuk pembantu AI', pct: 80, achieved: true },
    { level: 2, levelName: 'Penyesuai', label: 'Sesuaikan arahan mengikut konteks', pct: 75, achieved: true },
  ],
  highlights: [
    { kind: 'growth', points: 35 },
    { kind: 'challenges', completed: 8, total: 10 },
    { kind: 'hours', hours: 12 },
    { kind: 'rank', rank: 2, total: 16 },
  ],
  evidence: [
    { title: 'Penilaian ringkasan pelbagai sumber', score: 18, maxScore: 20,
      feedback: 'Perbandingan sumber jelas dan keputusan disokong oleh bukti yang relevan.' },
    { title: 'Latihan menambah baik arahan AI' },
  ],
  recommendations: [{
    course: {
      id: 'kursus-contoh', name: 'Kursus Contoh Membina Prototaip AI', framework_id: 'pintar_ai', target_level_no: 3,
      skill_keywords: ['prototaip'], description: 'Latihan contoh untuk mereka bentuk dan menilai prototaip AI.',
      registration_url: 'https://contoh.invalid/daftar', hrdc_claimable: false, is_active: true, sort_order: 1,
    },
    reason: 'Anda mencapai 3 kemahiran bertag dan boleh meneruskan ke tahap 3.',
  }],
};

const fixture: { fail: string; data: DataTranskrip; halaman: number }[] = [
  { fail: 'peserta-ujian-1-penuh.pdf', data: asas, halaman: 2 },
  {
    fail: 'peserta-ujian-2-separa.pdf', halaman: 2,
    data: {
      ...asas, participantName: 'Peserta Ujian 2', organizer: null, instructors: ['Pengajar Contoh A'],
      skills: [asas.skills[0], { ...asas.skills[1], pct: 60, achieved: false }],
      highlights: [{ kind: 'challenges', completed: 2, total: 5 }],
      evidence: [{ title: 'Latihan menyemak sumber contoh' }], recommendations: [],
    },
  },
  {
    fail: 'peserta-ujian-3-minimum.pdf', halaman: 1,
    data: {
      ...asas, participantName: 'Peserta Ujian 3', organizer: null, instructors: [],
      skills: [], highlights: [], evidence: [], recommendations: [],
    },
  },
];

async function utama() {
  await mkdir(keluar, { recursive: true });
  const veltrix = await readFile(join(process.cwd(), 'public', 'brand', 'veltrix-logo.png')).catch(() => undefined);
  for (const [i, f] of Array.from(fixture.entries())) {
    const token = String(i + 1).padStart(32, '0');
    const bytes = await janaPdf(f.data, 'https://contoh.invalid/transkrip/' + token, { veltrix });
    const path = join(keluar, f.fail);
    await writeFile(path, bytes);
    const pdf = await PDFDocument.load(await readFile(path));
    assert.equal(pdf.getPageCount(), f.halaman);
    for (const page of pdf.getPages()) {
      assert.equal(Math.round(page.getWidth()), 595);
      assert.equal(Math.round(page.getHeight()), 842);
    }
    console.log(f.fail + ' | ' + pdf.getPageCount() + ' halaman A4 | ' + bytes.length + ' bait');
  }
  console.log('3 PDF fixture disahkan');
}

utama().catch(e => { console.error(e); process.exitCode = 1; });

