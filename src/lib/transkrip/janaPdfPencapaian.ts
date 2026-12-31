/** KZ-TRK-T3: susun atur PDF transkrip pencapaian (versi 2). Koordinat y dari bawah halaman. */
import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import QRCode from 'qrcode';
import { formatJulatTarikhBm } from '@/lib/sijil/medan';
import type { DataPencapaian } from './jenis';
import { bungkus, teksHelvetica } from './janaPdf';
import { kadRingkasan, peratusBulat, peringkat } from './pencapaian';

const W = 595.28;
const H = 841.89;
const L = 46;
const R = W - 46;
const heks = (s: string) => rgb(...([0, 2, 4].map(i => parseInt(s.slice(i, i + 2), 16) / 255) as [number, number, number]));
const NAVY = heks('0A1628');
const ZAMRUD = heks('047857');
const EMAS = heks('D4AF37');
const KELABU = heks('4B5768');
const GARIS = heks('D5DAE1');
const LEMBUT = heks('F2F6F4');
const TREK = heks('D3E3DC');
const SEMASA = heks('8FB9A8');
const NOTA = heks('F0D988');
const PUTIH = rgb(1, 1, 1);
/** Ruang kaki dokumen (kotak NAVY 46 hingga 130) tidak boleh dilanggar isi. */
const DASAR = 140;
const BARIS_HALAMAN = 8;
export const PENAFIAN = 'Ini rekod kursus latihan. Ia bukan transkrip akademik universiti dan tidak memberikan jam kredit, gred akademik atau PNGK.';

type Pilihan = { veltrix?: Uint8Array; contoh?: boolean };

export async function janaPdfPencapaian(data: DataPencapaian, urlSah: string, pilihan: Pilihan = {}): Promise<Uint8Array> {
  // Rapatkan sela bahagian sebelum melimpah ke halaman kedua.
  let pdf = await lukis(data, urlSah, pilihan, 27);
  for (const sela of [22, 17]) {
    if (pdf.getPageCount() === 1 || data.assessments.length > BARIS_HALAMAN) break;
    const rapat = await lukis(data, urlSah, pilihan, sela);
    if (rapat.getPageCount() < pdf.getPageCount()) pdf = rapat;
  }
  return pdf.save();
}

async function lukis(data: DataPencapaian, urlSah: string, { veltrix, contoh }: Pilihan, sela: number) {
  const pdf = await PDFDocument.create();
  const [biasa, tebal, serif, serifCondong] = await Promise.all([
    StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic,
  ].map(f => pdf.embedFont(f)));
  pdf.setTitle('Transkrip Pencapaian Kursus');
  pdf.setCreator('Kuizen');
  let page: PDFPage;
  let y = 0;

  const lebar = (s: string, font: PDFFont, saiz: number) => font.widthOfTextAtSize(teksHelvetica(s, font), saiz);
  const tulis = (s: string, x: number, ty: number, size: number, font = biasa, color = NAVY) =>
    page.drawText(teksHelvetica(s, font), { x, y: ty, size, font, color });
  const kanan = (s: string, x: number, ty: number, size: number, font = biasa, color = NAVY) =>
    tulis(s, x - lebar(s, font, size), ty, size, font, color);
  const tengah = (s: string, x: number, ty: number, size: number, font = biasa, color = NAVY) =>
    tulis(s, x - lebar(s, font, size) / 2, ty, size, font, color);
  const kotak = (x: number, ky: number, width: number, height: number, color: typeof NAVY) =>
    page.drawRectangle({ x, y: ky, width, height, color });
  const garis = (x: number, gy: number, hujung: number, color: typeof NAVY, thickness: number) =>
    page.drawLine({ start: { x, y: gy }, end: { x: hujung, y: gy }, color, thickness });
  const semak = (x: number, ty: number) => {
    page.drawLine({ start: { x, y: ty + 3 }, end: { x: x + 2.8, y: ty }, color: ZAMRUD, thickness: 1.5 });
    page.drawLine({ start: { x: x + 2.8, y: ty }, end: { x: x + 8, y: ty + 7 }, color: ZAMRUD, thickness: 1.5 });
  };

  const halaman = () => {
    page = pdf.addPage([W, H]);
    kotak(0, H - 10, W, 10, NAVY);
    kotak(0, H - 12.5, W, 2.5, EMAS);
    page.drawRectangle({ x: 20, y: 20, width: W - 40, height: H - 52, borderColor: EMAS, borderWidth: 0.8 });
    if (contoh) {
      page.drawText('CONTOH', { x: 128, y: 300, size: 92, font: tebal, color: NAVY, opacity: 0.06, rotate: degrees(38) });
    }
  };
  const sambungan = () => {
    halaman();
    tulis('Transkrip Pencapaian Kursus (sambungan)', L, H - 52, 11, serif);
    kanan(data.refNo, R, H - 52, 8, tebal);
    garis(L, H - 60, R, NAVY, 1);
    y = H - 60;
  };
  /** Mulakan bahagian baharu; tajuk dan isi pertama tidak dipisahkan. */
  const bahagian = (tajuk: string, tinggiIsi: number) => {
    if (y - sela - 5 - tinggiIsi < DASAR) sambungan();
    y -= sela;
    tulis(tajuk, L, y, 13, serif);
    garis(L, y - 5, R, NAVY, 0.8);
    kotak(L, y - 6, 42, 2, EMAS);
    y -= 6;
  };

  halaman();
  if (veltrix?.length) {
    const logo = await pdf.embedPng(veltrix);
    page!.drawImage(logo, { x: L - 8, y: H - 88, width: 156, height: 156 * logo.height / logo.width });
  }
  [['No. rujukan', data.refNo], ['Tarikh dikeluarkan', data.issuedText], ['No. sijil', data.certificateNo]]
    .filter((b): b is [string, string] => Boolean(b[1])).forEach(([label, nilai], i) => {
      tulis(label, R - 158, H - 52 - i * 13, 8, biasa, KELABU);
      kanan(nilai, R, H - 52 - i * 13, 8, tebal);
    });
  tengah('TRANSKRIP PENCAPAIAN KURSUS', W / 2, H - 124, 21, serif);
  garis(W / 2 - 55, H - 133, W / 2 + 55, EMAS, 1.6);
  tengah('Rekod pencapaian peserta kursus latihan', W / 2, H - 148, 11.5, serifCondong, KELABU);

  // Maklumat peserta: medan tanpa data tidak dicetak; pasangan yang tinggal satu mengambil ruang kiri.
  garis(L, H - 170, R, NAVY, 1);
  y = H - 170;
  type Medan = [string, string | null];
  const barisMaklumat: Medan[][] = [
    [['Nama peserta', data.participantName]], [['Kursus', data.courseName]],
    [['Tarikh kursus', data.courseDate], ['Tempat', data.location]],
    [['Penganjur', data.organizer], ['Pengajar', data.instructors.join(', ')]],
  ];
  barisMaklumat.forEach((baris, i) => {
    const ada = baris.filter((m): m is [string, string] => Boolean(m[1]?.trim()));
    if (!ada.length) return;
    const saiz = i === 0 ? 10.5 : 9;
    const isi = ada.map(([, nilai], j) =>
      bungkus(nilai, tebal, saiz, ada.length === 1 ? R - L - 84 : j === 0 ? 330 - L - 84 - 10 : R - 406));
    const tinggi = 17 + (Math.max(...isi.map(b => b.length)) - 1) * (saiz + 2.5);
    ada.forEach(([label], j) => {
      const x = j === 0 ? L : 330;
      tulis(label, x, y - 12, 8.5, biasa, KELABU);
      isi[j].forEach((s, k) => tulis(s, j === 0 ? L + 84 : 406, y - 12 - k * (saiz + 2.5), saiz, tebal));
    });
    y -= tinggi;
    garis(L, y, R, GARIS, 0.6);
  });

  if (data.assessments.length) {
    const baris = data.assessments.map(p => {
      const pct = peratusBulat(p);
      return { ...p, pct, papar: pct >= 50, tajuk: bungkus(p.title, biasa, 9, R - 252 - (L + 30)) };
    });
    // Semua di bawah 50%: lajur markah tidak dicetak langsung.
    const adaMarkah = baris.some(b => b.papar);
    const kepala = () => {
      y -= 8 + 17;
      kotak(L, y, R - L, 17, NAVY);
      const h = (s: string, x: number, f: typeof tulis) => f(s, x, y + 5.5, 8, tebal, PUTIH);
      h('Bil.', L + 8, tulis);
      h('Penilaian', L + 30, tulis);
      h('Tarikh', R - 206, tengah);
      if (adaMarkah) { h('Betul', R - 122, tengah); h('Markah', R - 66, kanan); }
      h('Pencapaian', R - 8, kanan);
    };
    const tinggi = (b: typeof baris[number]) => 17.5 + (b.tajuk.length - 1) * 11;
    bahagian('Penilaian sepanjang kursus', 25 + tinggi(baris[0]));
    kepala();
    let sudahSambung = false;
    baris.forEach((b, i) => {
      const h = tinggi(b);
      if ((i === BARIS_HALAMAN && !sudahSambung) || y - h < DASAR) { sambungan(); kepala(); sudahSambung = true; }
      y -= h;
      if (i % 2 === 1) kotak(L, y, R - L, h, LEMBUT);
      const ty = y + h - 11.8;
      tulis(String(i + 1), L + 8, ty, 9);
      b.tajuk.forEach((s, j) => tulis(s, L + 30, ty - j * 11, 9));
      tengah(formatJulatTarikhBm(b.date), R - 206, ty, 8.5, biasa, KELABU);
      if (adaMarkah) {
        tengah(b.papar ? `${b.correct} / ${b.total}` : '-', R - 122, ty, 9);
        kanan(b.papar ? `${b.pct}%` : '-', R - 66, ty, 9, tebal);
      }
      const baik = b.pct >= 70;
      kanan(peringkat(b.pct), R - 8, ty, 9, baik ? tebal : biasa, baik ? ZAMRUD : NAVY);
    });
    garis(L, y, R, GARIS, 0.6);
  }

  const senaraiSemak = (tajuk: string, item: string[], nota?: string | null) => {
    const isi = item.map(s => bungkus(s, biasa, 9, 226));
    const tinggi = Array.from({ length: Math.ceil(isi.length / 2) }, (_, i) =>
      17 + (Math.max(isi[2 * i].length, isi[2 * i + 1]?.length ?? 0) - 1) * 11);
    bahagian(tajuk, 4 + tinggi.reduce((a, b) => a + b, 0) + (nota ? 13 : 0));
    y -= 4;
    tinggi.forEach((h, i) => {
      [0, 1].forEach(j => {
        if (!isi[2 * i + j]) return;
        semak(L + 2 + j * 252, y - 12);
        isi[2 * i + j].forEach((s, k) => tulis(s, L + 17 + j * 252, y - 12 - k * 11, 9));
      });
      y -= h;
    });
    if (nota) { y -= 13; tulis(nota, L, y + 2, 7.8, biasa, KELABU); }
  };
  if (data.activities.length) senaraiSemak('Aktiviti yang diluluskan pengajar', data.activities);
  if (data.skills.length) {
    senaraiSemak('Kemahiran ' + data.frameworkName, data.skills.map(s => `${s.label} (${s.levelName})`), data.reference);
  }

  if (data.followup) {
    const f = data.followup;
    const pct = peratusBulat(f);
    const papar = pct >= 50;
    const banding = f.coursePct;
    const tajuk = bungkus(f.title, tebal, 9.5, R - L - 148);
    const ayat = bungkus(`Dijawab pada ${formatJulatTarikhBm(f.date)}` +
      (f.daysAfter === null ? '.' : `, ${f.daysAfter} hari selepas kursus.`) +
      (papar ? ` ${f.correct} daripada ${f.total} jawapan betul.` : ''), biasa, 8.5, R - L - 148);
    const h = 70 + (tajuk.length - 1) * 12 + (ayat.length - 1) * 11;
    bahagian('Penilaian susulan selepas kursus', 8 + h);
    y -= 8 + h;
    kotak(L, y, R - L, h, LEMBUT);
    kotak(L, y, 3, h, ZAMRUD);
    const pusat = y + h / 2;
    if (papar) {
      tengah(`${pct}%`, L + 62, pusat - 4, 30, tebal, ZAMRUD);
      tengah(peringkat(pct), L + 62, pusat - 21, 9.5, tebal);
    } else tengah('Disertai', L + 62, pusat - 6, 19, tebal, ZAMRUD);
    page!.drawLine({ start: { x: L + 122, y: y + 10 }, end: { x: L + 122, y: y + h - 10 }, color: TREK, thickness: 1 });
    let ty = y + h - 17;
    tajuk.forEach(s => { tulis(s, L + 138, ty, 9.5, tebal); ty -= 12; });
    ty -= 1;
    ayat.forEach(s => { tulis(s, L + 138, ty, 8.5, biasa, KELABU); ty -= 11; });
    ty -= 3;
    if (banding === null) {
      tulis('Terima kasih kerana melengkapkan penilaian susulan ini.', L + 138, ty - 2, 8.5);
    } else {
      ([['Semasa kursus', banding, SEMASA], ['Susulan', pct, ZAMRUD]] as const).forEach(([label, nilai, warna]) => {
        tulis(label, L + 138, ty, 8, biasa, KELABU);
        kotak(L + 204, ty, 220, 5.5, TREK);
        kotak(L + 204, ty, 220 * nilai / 100, 5.5, warna);
        tulis(`${nilai}%`, L + 431, ty, 8, tebal);
        ty -= 13;
      });
    }
  }

  const kad = kadRingkasan(data);
  const petunjuk = data.assessments.length > 0 || data.followup !== null;
  if (kad.length) {
    bahagian('Ringkasan Pencapaian', 8 + 44 + 26);
    y -= 8 + 44;
    const w = (R - L - 8 * (kad.length - 1)) / kad.length;
    kad.forEach((k, i) => {
      const x = L + i * (w + 8);
      page.drawRectangle({ x, y, width: w, height: 44, color: PUTIH, borderColor: GARIS, borderWidth: 0.8 });
      kotak(x, y + 42, w, 2, ZAMRUD);
      tengah(k.angka, x + w / 2, y + 20, 19, tebal, ZAMRUD);
      tengah(k.label, x + w / 2, y + 8, Math.min(8, 8 * (w - 6) / lebar(k.label, biasa, 8)), biasa, KELABU);
    });
  }
  if (petunjuk) {
    if (y - 26 < DASAR - 4) sambungan();
    tulis('Cemerlang 80 hingga 100%  |  Baik 70 hingga 79%  |  Memuaskan 50 hingga 69%', L, y - 14, 7.8, biasa, KELABU);
    tulis('Disertai: penilaian dijawab, markah di bawah 50% tidak dipaparkan.', L, y - 24, 7.8, biasa, KELABU);
  }

  kotak(L, 46, R - L, 84, NAVY);
  const qr = await pdf.embedPng(await QRCode.toBuffer(urlSah, { type: 'png', margin: 2, scale: 8, color: { dark: '#0A1628', light: '#FFFFFF' } }));
  kotak(L + 7, 53, 70, 70, PUTIH);
  page!.drawImage(qr, { x: L + 9, y: 55, width: 66, height: 66 });
  tulis('Dikeluarkan oleh Veltrix Technology Center', L + 90, 113, 12.5, serif, PUTIH);
  garis(L + 90, 106.5, L + 150, EMAS, 1.2);
  let ty = 94;
  for (const s of bungkus('Imbas kod QR untuk mengesahkan transkrip ini. Dokumen ini dijana oleh komputer dan tidak memerlukan tandatangan.', biasa, 8.2, R - L - 100)) {
    tulis(s, L + 90, ty, 8.2, biasa, PUTIH);
    ty -= 10.5;
  }
  ty -= 2;
  for (const s of bungkus(PENAFIAN, tebal, 8.2, R - L - 100)) { tulis(s, L + 90, ty, 8.2, tebal, NOTA); ty -= 10.5; }

  const semua = pdf.getPages();
  semua.forEach((p, i) => {
    page = p;
    kanan(`Halaman ${i + 1} daripada ${semua.length}`, R, 30, 7.8, biasa, KELABU);
    if (contoh) tulis('CONTOH: data rekaan untuk ujian', L, 30, 7.8, tebal, ZAMRUD);
  });
  return pdf;
}
