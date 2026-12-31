import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage } from 'pdf-lib';
import QRCode from 'qrcode';
import { terjemah, type KunciKamus } from '@/lib/i18n';
import { bahagianDipapar } from './kira';
import type { Bahasa, DataTranskrip, Kemahiran, Sorotan } from './jenis';

const W = 595.28;
const H = 841.89;
const M = 46;
const L = W - 2 * M;
const ZAMRUD = rgb(4 / 255, 120 / 255, 87 / 255);
const BIRU = rgb(10 / 255, 22 / 255, 40 / 255);
const EMAS = rgb(212 / 255, 175 / 255, 55 / 255);
const CERAH = rgb(242 / 255, 246 / 255, 244 / 255);
const SEGMENT = rgb(210 / 255, 228 / 255, 219 / 255);
const SEMPADAN = rgb(226 / 255, 232 / 255, 240 / 255);
const KELABU = rgb(82 / 255, 96 / 255, 113 / 255);
const PUTIH = rgb(1, 1, 1);

export function teksHelvetica(s: string, font: PDFFont) {
  return Array.from(s.normalize('NFC').replace(/[\r\n\t]+/g, ' '), c => {
    try { font.encodeText(c); return c; } catch { return '?'; }
  }).join('');
}

export function bungkus(s: string, font: PDFFont, saiz: number, lebar: number) {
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

function barisMuat(teks: string, font: PDFFont, saiz: number, lebar: number, maks: number) {
  const baris = bungkus(teks, font, saiz, lebar);
  if (baris.length <= maks) return baris;
  const pendek = baris.slice(0, maks);
  let akhir = pendek[maks - 1];
  while (font.widthOfTextAtSize(akhir + '...', saiz) > lebar && akhir.length) akhir = akhir.slice(0, -1);
  pendek[maks - 1] = akhir.trimEnd() + '...';
  return pendek;
}

function kad(s: Sorotan, lang: Bahasa): [string, KunciKamus, Record<string, number>] {
  const nombor = (n: number) => new Intl.NumberFormat(lang === 'ms' ? 'ms-MY' : 'en-GB').format(n);
  switch (s.kind) {
    case 'growth': return ['+' + nombor(s.points), 'transkrip.growth', {}];
    case 'challenges': return [nombor(s.completed) + '/' + nombor(s.total), 'transkrip.challenges', {}];
    case 'hours': return [nombor(s.hours), 'transkrip.hours', {}];
    case 'rank': return [lang === 'ms' ? 'Ke-' + nombor(s.rank) : '#' + nombor(s.rank), 'transkrip.rank', { total: s.total }];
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
  const dicapai = data.skills.filter(s => s.achieved);
  const bertahap = new Map<number, Kemahiran[]>();
  for (const s of dicapai) {
    const kumpulan = bertahap.get(s.level) ?? [];
    kumpulan.push(s);
    bertahap.set(s.level, kumpulan);
  }
  const tahap = Array.from(bertahap.values()).sort((a, b) => a[0].level - b[0].level);

  pdf.setTitle(t('transkrip.title'));
  pdf.setCreator('Kuizen');
  let page = pdf.addPage([W, H]);
  let y = 0;

  const kotak = (x: number, top: number, width: number, height: number, color?: typeof BIRU,
    borderColor?: typeof BIRU, borderWidth = 0.8) => {
    page.drawRectangle({ x, y: H - top - height, width, height, color, borderColor,
      borderWidth: borderColor ? borderWidth : 0 });
  };
  const garis = (x: number, top: number, hujung: number, color: typeof BIRU, thickness = 0.8) => {
    page.drawLine({ start: { x, y: H - top }, end: { x: hujung, y: H - top }, color, thickness });
  };
  const tulis = (s: string, x: number, top: number, saiz: number, font = biasa, color = BIRU) => {
    page.drawText(teksHelvetica(s, font), { x, y: H - top - saiz, size: saiz, font, color });
  };
  const tengah = (s: string, x: number, top: number, saiz: number, font = biasa, color = BIRU) => {
    tulis(s, x - font.widthOfTextAtSize(teksHelvetica(s, font), saiz) / 2, top, saiz, font, color);
  };
  const jarakHuruf = (s: string, x: number, top: number, saiz: number, jarak: number, pusat = false) => {
    const aksara = Array.from(teksHelvetica(s, tebal), huruf => ({
      huruf, lebar: tebal.widthOfTextAtSize(huruf, saiz),
    }));
    const lebar = aksara.reduce((jumlah, a) => jumlah + a.lebar, 0) + jarak * (aksara.length - 1);
    let mula = pusat ? x - lebar / 2 : x;
    for (const { huruf, lebar: aksaraLebar } of aksara) {
      if (huruf !== ' ') tulis(huruf, mula, top, saiz, tebal);
      mula += aksaraLebar + jarak;
    }
  };
  const semak = (x: number, top: number, saiz: number, color: typeof BIRU) => {
    const p1 = { x: x - saiz * 0.45, y: H - top };
    const p2 = { x: x - saiz * 0.14, y: H - top - saiz * 0.27 };
    const p3 = { x: x + saiz * 0.47, y: H - top + saiz * 0.29 };
    page.drawLine({ start: p1, end: p2, color, thickness: saiz * 0.16 });
    page.drawLine({ start: p2, end: p3, color, thickness: saiz * 0.16 });
  };
  const asas = () => {
    kotak(0, 0, W, 10.6, BIRU);
    kotak(0, 10.6, W, 2.4, EMAS);
    kotak(19.2, 26.4, W - 38.4, H - 52.8, undefined, EMAS, 0.7);
    garis(M, 786, W - M, EMAS, 0.65);
    const kaki = barisMuat(data.reference ?? 'Kuizen', biasa, 9, L - 28, 2);
    kaki.forEach((s, i) => tulis(s, M, 794 + i * 10, 9, biasa, KELABU));
    const nombor = String(pdf.getPageCount());
    tulis(nombor, W - M - tebal.widthOfTextAtSize(nombor, 10), 794, 10, tebal);
  };
  const tajukBahagian = (s: string, top: number) => {
    tulis(s, M, top, 15.5, tebal);
    garis(M, top + 23, W - M, BIRU);
    garis(M, top + 23, M + 48, EMAS, 2.7);
    return top + 36;
  };
  const helaian = () => {
    page = pdf.addPage([W, H]);
    asas();
    jarakHuruf(t('transkrip.title').toLocaleUpperCase(data.lang), M, 48, 11, 1.2);
    garis(M, 68, W - M, EMAS);
    y = 91;
  };
  const ruang = (h: number) => { if (y + h > 760) helaian(); };
  const aset = async (bytes?: Uint8Array): Promise<PDFImage | undefined> => {
    if (!bytes?.length) return;
    try { return bytes[0] === 0x89 ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes); }
    catch { return; }
  };
  const kotakLogo = (x: number, top: number, img?: PDFImage, kanan = false) => {
    if (!img) {
      kotak(x, top, 120, 43, undefined, BIRU);
      jarakHuruf('VELTRIX', x + 60, top + 13, 16, 1.8, true);
      return;
    }
    // Logo sebenar: tanpa bingkai, tinggi maksimum 36 pt, lebar maksimum 150 pt.
    const skala = Math.min(150 / img.width, 36 / img.height);
    const width = img.width * skala;
    const height = img.height * skala;
    const kiri = kanan ? x + 120 - width : x;
    page.drawImage(img, { x: kiri, y: H - top - (43 + height) / 2, width, height });
  };
  const [veltrix, penganjur] = await Promise.all([aset(logo.veltrix), aset(logo.organizer)]);
  const minimum = !papar.highlights && !papar.skills;
  asas();
  kotakLogo(M, minimum ? 59 : 44, veltrix);
  if (penganjur) kotakLogo(W - M - 120, minimum ? 59 : 44, penganjur, true);

  const kepala = minimum ? 141 : 109;
  jarakHuruf(t('transkrip.title').toLocaleUpperCase(data.lang), W / 2, kepala, 23, 2.3, true);
  garis(W / 2 - 67, kepala + 39, W / 2 + 67, EMAS, 1.4);
  const nama = teksHelvetica(data.participantName, tebal);
  const saizNama = Math.max(21, Math.min(minimum ? 43 : 35, L * 35 / Math.max(L * 0.6, tebal.widthOfTextAtSize(nama, 35))));
  const barisNama = barisMuat(nama, tebal, saizNama, L, 2);
  const namaTop = kepala + (minimum ? 68 : 51);
  barisNama.forEach((s, i) => tengah(s, W / 2, namaTop + i * (saizNama + 3), saizNama, tebal, ZAMRUD));
  const kursusTop = namaTop + barisNama.length * (saizNama + 3) + (minimum ? 13 : 5);
  const saizKursus = minimum ? 20 : 16.5;
  const kursus = barisMuat(data.courseName, biasa, saizKursus, L - 10, 2);
  kursus.forEach((s, i) => tengah(s, W / 2, kursusTop + i * (saizKursus + 3), saizKursus));
  y = Math.max(minimum ? 333 : 242, kursusTop + kursus.length * (saizKursus + 3) + (minimum ? 33 : 19));

  const medan = [
    ...(data.courseDate?.trim() ? [t('transkrip.date') + ': ' + formatTarikhTranskrip(data.courseDate, data.lang)] : []),
    ...(data.organizer?.trim() ? [t('transkrip.organizer', { name: data.organizer })] : []),
  ];
  const pengajar = data.instructors.filter(n => n.trim());
  const saizMedan = minimum ? 13.5 : 11.5;
  const duaLajur = medan.length === 2;
  const barisMedan = medan.map(s => barisMuat(s, biasa, saizMedan, duaLajur ? L / 2 - 32 : L - 34, 2));
  const barisPengajar = pengajar.length
    ? barisMuat(t('transkrip.instructors', { name: pengajar.join(', ') }), biasa, saizMedan, L - 34, 2) : [];
  if (medan.length || pengajar.length) {
    const rentak = saizMedan + 3;
    const hMedan = Math.max(0, ...barisMedan.map(b => b.length)) * rentak;
    const pembahagi = hMedan > 0 && barisPengajar.length > 0;
    const h = Math.max(minimum ? 71 : 61, 20 + hMedan + (pembahagi ? 8 : 0) + barisPengajar.length * rentak);
    kotak(M, y, L, h, CERAH);
    kotak(M, y, 3, h, ZAMRUD);
    let top = y + (h - hMedan - barisPengajar.length * rentak - (pembahagi ? 8 : 0)) / 2;
    barisMedan.forEach((b, i) => b.forEach((s, j) => tulis(s, M + 17 + i * L / 2, top + j * rentak, saizMedan)));
    top += hMedan;
    if (pembahagi) {
      garis(M + 17, top + 4, W - M - 17, SEGMENT, 0.5);
      top += 8;
    }
    barisPengajar.forEach((s, i) => tulis(s, M + 17, top + i * rentak, saizMedan));
    y += h;
  }

  const padat = y > 322 || tahap.length > 4;
  const selaBahagian = padat ? 14 : 24;
  if (papar.highlights) {
    y = tajukBahagian(t('transkrip.highlights'), y + selaBahagian);
    const tinggi = padat ? 82 : 110;
    const lebar = (L - 8 * (data.highlights.length - 1)) / data.highlights.length;
    data.highlights.forEach((s, i) => {
      const x = M + i * (lebar + 8);
      const [angka, k, v] = kad(s, data.lang);
      kotak(x, y, lebar, tinggi, PUTIH, SEMPADAN);
      kotak(x, y, lebar, 3.8, ZAMRUD);
      const saiz = Math.min(padat ? 28 : 35, 35 * (lebar - 14) / tebal.widthOfTextAtSize(angka, 35));
      tengah(angka, x + lebar / 2, y + 14, saiz, tebal, ZAMRUD);
      garis(x + lebar / 2 - 14, y + (padat ? 49 : 62), x + lebar / 2 + 14, EMAS, 1.35);
      barisMuat(t(k, v), biasa, 10.5, lebar - 18, 2).forEach((b, j) =>
        tengah(b, x + lebar / 2, y + (padat ? 54 : 71) + 12 * j, 10.5, biasa, KELABU));
    });
    y += tinggi;
  }
  if (papar.skills) {
    const n = dicapai.length;
    const kunci = n === 1 ? 'transkrip.achievedCountOne' : 'transkrip.achievedCount';
    y = tajukBahagian(t(kunci, { n }), y + selaBahagian);
    const lajur = tahap.length > 4 ? 3 : Math.min(2, tahap.length);
    const baris = Math.ceil(tahap.length / lajur);
    const h = Math.min(62, Math.max(19, (612 - y - (baris - 1) * 6) / baris));
    const lebar = (L - 8 * (lajur - 1)) / lajur;
    tahap.forEach((k, i) => {
      const x = M + (i % lajur) * (lebar + 8);
      const atas = y + Math.floor(i / lajur) * (h + 6);
      const tengahY = atas + h / 2;
      const radius = h < 30 ? 7 : h < 50 ? 10 : 14;
      kotak(x, atas, lebar, h, CERAH);
      page.drawCircle({ x: x + radius + 12, y: H - tengahY, size: radius, color: ZAMRUD });
      semak(x + radius + 12, tengahY, radius, PUTIH);
      const mula = x + radius * 2 + 25;
      const saiz = h < 30 ? 8.5 : lajur === 3 ? 10 : 13;
      const label = t('transkrip.level', { n: k[0].level, name: k[0].levelName });
      const lebarDalam = x + lebar - 13 - mula;
      tulis(barisMuat(label, tebal, saiz, lebarDalam, 1)[0] ?? '', mula, tengahY - saiz - 1, saiz, tebal);
      const jumlah = Math.max(3, data.skills.filter(s => s.level === k[0].level).length);
      const slot = Math.min(jumlah, 8);
      const aktif = Math.ceil(slot * k.length / jumlah);
      const segmen = (lebarDalam - (slot - 1) * 3) / slot;
      for (let j = 0; j < slot; j++) kotak(mula + j * (segmen + 3), tengahY + 6, segmen, h < 30 ? 3 : 5, j < aktif ? ZAMRUD : SEGMENT);
    });
    y += baris * h + (baris - 1) * 6;
  }

  const qrTop = Math.min(655, Math.max(minimum ? 459 : 563, y + (padat ? 15 : 25)));
  const qrH = Math.min(minimum ? 153 : 138, 775 - qrTop);
  const qrSize = Math.min(minimum ? 116 : 107, qrH - 25);
  const qr = await pdf.embedPng(await QRCode.toBuffer(urlSah, { type: 'png', margin: 4, scale: 8, color: { dark: '#0A1628', light: '#FFFFFF' } }));
  kotak(M, qrTop, L, qrH, BIRU);
  kotak(M + 6, qrTop + 6, L - 12, qrH - 12, undefined, EMAS);
  page.drawImage(qr, { x: M + 19, y: H - qrTop - (qrH + qrSize) / 2, width: qrSize, height: qrSize });
  const xTeks = M + 148;
  const teksQR = barisMuat(t('transkrip.scan'), tebal, 16, 231, 3);
  const tQR = qrTop + qrH / 2 - (teksQR.length * 21 + 13) / 2;
  teksQR.forEach((s, i) => tulis(s, xTeks, tQR + i * 21, 16, tebal, PUTIH));
  garis(xTeks, tQR + teksQR.length * 21 + 8, xTeks + 57, EMAS, 1.4);
  const meteraiX = W - M - 58;
  const meteraiY = qrTop + qrH / 2;
  for (const r of [36, 29]) {
    page.drawCircle({ x: meteraiX, y: H - meteraiY, size: r, borderColor: EMAS, borderWidth: r === 36 ? 1.8 : 0.7 });
  }
  semak(meteraiX, meteraiY, 29, EMAS);

  const kadButir = (tajuk: string, baris: { teks: string; warna?: typeof BIRU }[], pct?: number) => {
    const label = barisMuat(tajuk, tebal, 12, L - 28, 3);
    const isi = baris.flatMap(b => barisMuat(b.teks, biasa, 10.5, L - 28, 8)
      .map(s => ({ teks: s, warna: b.warna ?? KELABU })));
    const h = 21 + label.length * 15 + isi.length * 14 + (pct === undefined ? 0 : 10);
    ruang(h);
    kotak(M, y, L, h, CERAH);
    kotak(M, y, 3, h, ZAMRUD);
    label.forEach((s, i) => tulis(s, M + 14, y + 10 + i * 15, 12, tebal));
    isi.forEach((b, i) => tulis(b.teks, M + 14, y + 10 + label.length * 15 + i * 14, 10.5, biasa, b.warna));
    if (pct !== undefined) {
      kotak(M + 14, y + h - 12, L - 28, 4, SEGMENT);
      kotak(M + 14, y + h - 12, (L - 28) * Math.max(0, Math.min(100, pct)) / 100, 4, ZAMRUD);
    }
    y += h + 8;
  };
  const bahagian = (k: KunciKamus) => {
    ruang(110);
    y = tajukBahagian(t(k), y);
  };

  if (papar.skills || papar.evidence || papar.recommendations) helaian();
  if (papar.skills) {
    bahagian('transkrip.skills');
    for (const kumpulan of tahap) {
      ruang(84);
      const { level, levelName } = kumpulan[0];
      const namaTahap = barisMuat(t('transkrip.level', { n: level, name: levelName }), tebal, 12, L, 2);
      namaTahap.forEach((s, i) => tulis(s, M, y + i * 15, 12, tebal, ZAMRUD));
      y += namaTahap.length * 15 + 6;
      for (const s of kumpulan) kadButir(s.label + '  ' + s.pct + '%', [], s.pct);
      y += 7;
    }
  }
  if (papar.evidence) {
    bahagian('transkrip.evidence');
    for (const b of data.evidence) {
      const skor = b.score === undefined ? '' : '  (' + b.score + (b.maxScore ? '/' + b.maxScore : '') + ')';
      kadButir(b.title + skor, b.feedback ? [{ teks: b.feedback }] : []);
    }
    y += 10;
  }
  if (papar.recommendations) {
    bahagian('transkrip.next');
    for (const c of data.recommendations) {
      kadButir(c.course.name, [
        { teks: c.reason, warna: BIRU },
        ...(c.course.description ? [{ teks: c.course.description }] : []),
        ...(c.course.hrdc_claimable ? [{ teks: t('transkrip.hrdc'), warna: ZAMRUD }] : []),
        { teks: c.course.registration_url, warna: ZAMRUD },
      ]);
    }
  }
  return pdf.save();
}
