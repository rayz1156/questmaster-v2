import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import QRCode from 'qrcode';
import { terjemah, type KunciKamus } from '@/lib/i18n';
import { bahagianDipapar } from './kira';
import type { DataTranskrip, Sorotan } from './jenis';

const W = 595.28;
const H = 841.89;
const M = 44;
const L = W - 2 * M;
const ZAMRUD = rgb(4 / 255, 120 / 255, 87 / 255);
const BIRU = rgb(10 / 255, 22 / 255, 40 / 255);
const EMAS = rgb(212 / 255, 175 / 255, 55 / 255);
const CERAH = rgb(0.94, 0.98, 0.96);
const KELABU = rgb(0.32, 0.38, 0.43);
const PUTIH = rgb(1, 1, 1);

function teksHelvetica(s: string, font: PDFFont) {
  return Array.from(s.normalize('NFC').replace(/[\r\n\t]+/g, ' '), c => {
    try { font.encodeText(c); return c; } catch { return '?'; }
  }).join('');
}

function bungkus(s: string, font: PDFFont, saiz: number, lebar: number) {
  const hasil: string[] = [];
  let baris = '';
  for (const kata of teksHelvetica(s, font).split(/\s+/).filter(Boolean)) {
    const sambung = baris ? baris + ' ' + kata : kata;
    if (font.widthOfTextAtSize(sambung, saiz) <= lebar) {
      baris = sambung;
      continue;
    }
    if (baris) hasil.push(baris);
    baris = '';
    for (const c of kata) {
      if (font.widthOfTextAtSize(baris + c, saiz) > lebar) {
        hasil.push(baris);
        baris = '';
      }
      baris += c;
    }
  }
  if (baris) hasil.push(baris);
  return hasil;
}

function kad(s: Sorotan): [KunciKamus, Record<string, number>] {
  switch (s.kind) {
    case 'growth': return ['transkrip.growth', { n: s.points }];
    case 'challenges': return ['transkrip.challenges', { n: s.completed, total: s.total }];
    case 'hours': return ['transkrip.hours', { n: s.hours }];
    case 'rank': return ['transkrip.rank', { n: s.rank, total: s.total }];
  }
}

export function formatTarikhTranskrip(tarikh: string, bahasa: DataTranskrip['lang']) {
  const d = new Date(tarikh);
  if (!Number.isFinite(d.valueOf())) return tarikh;
  return d.toLocaleDateString(bahasa === 'ms' ? 'ms-MY' : 'en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

export async function janaPdf(
  data: DataTranskrip, urlSah: string,
  logo: { veltrix?: Uint8Array; organizer?: Uint8Array } = {},
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const biasa = await pdf.embedFont(StandardFonts.Helvetica);
  const tebal = await pdf.embedFont(StandardFonts.HelveticaBold);
  const t = (k: KunciKamus, v?: Record<string, string | number>) => terjemah(data.lang, k, v);
  const papar = bahagianDipapar(data);
  pdf.setTitle(t('transkrip.title'));
  pdf.setCreator('Kuizen');
  let page = pdf.addPage([W, H]);
  let y = H - 78;

  const tulis = (s: string, x: number, top: number, saiz: number, font = biasa, color = BIRU) => {
    page.drawText(teksHelvetica(s, font), { x, y: top - saiz, size: saiz, font, color });
  };
  const asas = () => {
    page.drawRectangle({ x: 0, y: H - 7, width: W, height: 7, color: ZAMRUD });
    page.drawLine({ start: { x: M, y: 51 }, end: { x: W - M, y: 51 }, color: EMAS, thickness: 0.6 });
    const kaki = data.reference ?? 'Kuizen';
    for (const [i, baris] of Array.from(bungkus(kaki, biasa, 8, L - 35).slice(0, 2).entries())) {
      tulis(baris, M, 43 - i * 10, 8, biasa, KELABU);
    }
    tulis(String(pdf.getPageCount()), W - M - 12, 43, 8, biasa, KELABU);
  };
  const helaian = () => {
    page = pdf.addPage([W, H]);
    asas();
    tulis(t('transkrip.title'), M, H - 34, 10, tebal, ZAMRUD);
    y = H - 68;
  };
  const ruang = (h: number) => { if (y - h < 68) helaian(); };
  const perenggan = (s: string, saiz: number, font = biasa, color = BIRU, lebar = L) => {
    for (const baris of bungkus(s, font, saiz, lebar)) {
      ruang(saiz + 4);
      tulis(baris, M, y, saiz, font, color);
      y -= saiz + 4;
    }
  };
  const tajuk = (k: KunciKamus) => {
    ruang(75);
    perenggan(t(k), 19, tebal, ZAMRUD);
    y -= 8;
  };
  const letakLogo = async (bytes: Uint8Array | undefined, kanan: boolean) => {
    if (!bytes?.length) return;
    try {
      const img = bytes[0] === 0x89 ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
      const skala = Math.min(110 / img.width, 36 / img.height);
      page.drawImage(img, { x: kanan ? W - M - img.width * skala : M, y: H - 80,
        width: img.width * skala, height: img.height * skala });
    } catch {
      // Aset pilihan yang rosak tidak menghalang transkrip.
    }
  };

  asas();
  await letakLogo(logo.veltrix, false);
  await letakLogo(logo.organizer, true);
  y = H - 111;
  perenggan(t('transkrip.title'), 15, tebal, ZAMRUD);
  y -= 13;
  perenggan(data.participantName, 32, tebal);
  y -= 9;
  perenggan(data.courseName, 20);
  y -= 10;
  perenggan(formatTarikhTranskrip(data.courseDate, data.lang), 12, biasa, KELABU);
  if (data.organizer) perenggan(t('transkrip.organizer', { name: data.organizer }), 11, biasa, KELABU);
  if (data.instructors.length) perenggan(t('transkrip.instructors', { name: data.instructors.join(', ') }), 11, biasa, KELABU);
  perenggan(data.frameworkName, 11, tebal, KELABU);
  y -= 24;

  if (papar.highlights) {
    tajuk('transkrip.highlights');
    const lebar = (L - 12) / 2;
    for (const [i, s] of Array.from(data.highlights.entries())) {
      if (i % 2 === 0) ruang(70);
      const x = M + (i % 2) * (lebar + 12);
      const [k, v] = kad(s);
      page.drawRectangle({ x, y: y - 58, width: lebar, height: 58, color: CERAH });
      for (const [j, baris] of Array.from(bungkus(t(k, v), tebal, 12, lebar - 24).entries())) {
        tulis(baris, x + 12, y - 12 - 15 * j, 12, tebal, ZAMRUD);
      }
      if (i % 2 === 1 || i === data.highlights.length - 1) y -= 70;
    }
  }
  ruang(125);
  const qrPng = await QRCode.toBuffer(urlSah, { type: 'png', margin: 2, width: 256 });
  const qr = await pdf.embedPng(qrPng);
  page.drawRectangle({ x: M, y: y - 105, width: L, height: 105, color: BIRU });
  page.drawImage(qr, { x: M + 9, y: y - 96, width: 87, height: 87 });
  for (const [i, s] of Array.from(bungkus(t('transkrip.scan'), tebal, 13, L - 130).entries())) {
    tulis(s, M + 111, y - 18 - 17 * i, 13, tebal, PUTIH);
  }
  for (const [i, s] of Array.from(bungkus(urlSah, biasa, 8, L - 130).entries())) {
    tulis(s, M + 111, y - 59 - 11 * i, 8, biasa, PUTIH);
  }

  if (papar.skills || papar.evidence || papar.recommendations) helaian();
  if (papar.skills) {
    tajuk('transkrip.skills');
    let tahap = 0;
    for (const k of data.skills.filter(s => s.achieved)) {
      ruang(75);
      if (tahap !== k.level) {
        tahap = k.level;
        perenggan(t('transkrip.level', { n: k.level, name: k.levelName }), 12, tebal, ZAMRUD);
      }
      perenggan(k.label + '  ' + k.pct + '%', 11, tebal);
      ruang(16);
      page.drawRectangle({ x: M, y: y - 5, width: L, height: 5, color: CERAH });
      page.drawRectangle({ x: M, y: y - 5, width: L * k.pct / 100, height: 5, color: ZAMRUD });
      y -= 18;
    }
  }
  if (papar.evidence) {
    tajuk('transkrip.evidence');
    for (const b of data.evidence) {
      ruang(32);
      const skor = b.score === undefined ? '' : '  (' + b.score + (b.maxScore ? '/' + b.maxScore : '') + ')';
      perenggan(b.title + skor, 11, tebal);
      if (b.feedback) perenggan(b.feedback, 10, biasa, KELABU);
      y -= 8;
    }
  }
  if (papar.recommendations) {
    tajuk('transkrip.next');
    for (const c of data.recommendations) {
      ruang(70);
      perenggan(c.course.name, 12, tebal);
      perenggan(c.reason, 11);
      if (c.course.description) perenggan(c.course.description, 10, biasa, KELABU);
      if (c.course.hrdc_claimable) perenggan(t('transkrip.hrdc'), 10, tebal, ZAMRUD);
      perenggan(c.course.registration_url, 9, biasa, ZAMRUD);
      y -= 10;
    }
  }
  return pdf.save();
}

