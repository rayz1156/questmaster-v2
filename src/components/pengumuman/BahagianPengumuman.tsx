'use client';

/**
 * Bahagian pengumuman pada papan pembelajaran pelajar (KZ-056 bahagian D).
 *
 * Paparkan semua pengumuman yang dipin tambah tiga yang terbaru; butang
 * "Lihat semua pengumuman" membuka senarai penuh dengan Muat lagi. Bahagian
 * disembunyikan sepenuhnya bila kelas tiada pengumuman. Pelajar hanya
 * membaca: tiada menu "..." (KadPengumuman dipanggil tanpa bolehUrus).
 *
 * Bingkai telefon 21b: kad penuh lebar, jarak 16px (grid gap-4).
 */
import { useEffect, useState } from 'react';
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import KadPengumuman from '@/components/pengumuman/KadPengumuman';
import {
  petaNamaPenulis,
  senaraiPengumuman,
  type Pengumuman,
} from '@/lib/pengumuman';

/** Cukup untuk semua dipin + 3 terbaru dalam kelas biasa. */
const HAD_AWAL = 30;
const HAD_MUAT = 20;
/** Cip "Baharu" bagi pengumuman kurang 7 hari. */
const MS_TUJUH_HARI = 7 * 86400 * 1000;

export default function BahagianPengumuman({ classId }: { classId: string }) {
  const { t } = useBahasa();
  const [senarai, setSenarai] = useState<Pengumuman[]>([]);
  const [jumlah, setJumlah] = useState(0);
  const [namaPeta, setNamaPeta] = useState<Map<string, string>>(new Map());
  const [sedia, setSedia] = useState(false);
  const [paparSemua, setPaparSemua] = useState(false);

  useEffect(() => {
    let alive = true;
    senaraiPengumuman(classId, { had: HAD_AWAL })
      .then((hasil) => {
        if (!alive) return;
        setSenarai(hasil.senarai);
        setJumlah(hasil.jumlah);
        setSedia(true);
      })
      .catch(() => {
        if (alive) setSedia(true);
      });
    petaNamaPenulis(classId).then((peta) => {
      if (alive) setNamaPeta(peta);
    });
    return () => {
      alive = false;
    };
  }, [classId]);

  // Sembunyikan bahagian jika tiada pengumuman (tiket bahagian D).
  if (!sedia || senarai.length === 0) return null;

  const muatLagi = async () => {
    const terakhir = senarai[senarai.length - 1];
    if (!terakhir) return;
    try {
      const hasil = await senaraiPengumuman(classId, {
        had: HAD_MUAT,
        selepas: terakhir.created_at,
      });
      setSenarai((sediaSenarai) => [...sediaSenarai, ...hasil.senarai]);
    } catch { /* muat lagi gagal: senarai sedia ada kekal */ }
  };

  const baruSemua = (p: Pengumuman) =>
    Date.now() - new Date(p.created_at).getTime() < MS_TUJUH_HARI;

  // Paparan ringkas: semua yang dipin, kemudian 3 terbaru yang tidak dipin.
  const dipin = senarai.filter((p) => p.pinned);
  const tidakPin = senarai.filter((p) => !p.pinned);
  const paparan = paparSemua
    ? senarai
    : [...dipin, ...tidakPin.slice(0, 3)];

  return (
    <section className="mb-6">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-[16px] font-semibold text-ink-strong">
          {t('pengumuman.tajukHalaman')}
        </h2>
      </div>

      {/* Kad penuh lebar, jarak 16px (gap-4), tanpa menu "..." pelajar. */}
      <div className="grid gap-4">
        {paparan.map((p) => (
          <KadPengumuman
            key={p.id}
            pengumuman={p}
            namaPenulis={p.author_id ? namaPeta.get(p.author_id) ?? null : null}
            baharu={baruSemua(p)}
          />
        ))}
      </div>

      {!paparSemua && senarai.length > paparan.length ? (
        <button
          type="button"
          onClick={() => setPaparSemua(true)}
          className="mt-4 w-full rounded-[10px] border border-hairline px-4 py-2 text-sm font-semibold text-ink-muted hover:bg-canvas"
        >
          {t('pengumuman.lihatSemua')}
        </button>
      ) : null}

      {paparSemua && senarai.length < jumlah ? (
        <button
          type="button"
          onClick={() => void muatLagi()}
          className="mt-4 w-full rounded-[10px] border border-hairline px-4 py-2 text-sm font-semibold text-ink-muted hover:bg-canvas"
        >
          {t('pengumuman.muatLagi')}
        </button>
      ) : null}
    </section>
  );
}
