'use client';
/**
 * /educator/classes/[id]/announcements: pengumuman kelas (KZ-056).
 *
 * Pendidik menulis pengumuman, memilih pin dan memadam; pelajar hanya membaca
 * (paparan pelajar berada pada papan pembelajaran mereka). Semua akses
 * dijaga oleh RLS jadual qm_class_announcements; halaman ini memanggil
 * lapisan data dalam src/lib/pengumuman.ts sahaja.
 *
 * Fail ini hanya `export default` (peraturan tiket). Tab kelas diambil
 * semula oleh ClassShell.
 */
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Megaphone } from 'lucide-react';
import Shell from '@/components/Shell';
import ClassShell from '@/components/ClassShell';
import { EDU_TABS } from '@/lib/eduTabs';
import { Alert, CheckRadio, Field, Input, Textarea } from '@/components/ui';
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import KadPengumuman from '@/components/pengumuman/KadPengumuman';
import {
  ciptaPengumuman,
  kemaskiniPengumuman,
  padamPengumuman,
  petaNamaPenulis,
  senaraiPengumuman,
  type Pengumuman,
} from '@/lib/pengumuman';

const HAD_ISI = 2000;
const HAD_TAJUK = 120;
const HAD_MUAT = 20;

export default function HalamanPengumumanKelas() {
  const params = useParams<{ id: string }>();
  const classId = String(params.id || '');
  const { t } = useBahasa();

  const [senarai, setSenarai] = useState<Pengumuman[]>([]);
  const [jumlah, setJumlah] = useState(0);
  const [namaPeta, setNamaPeta] = useState<Map<string, string>>(new Map());
  const [sedia, setSedia] = useState(false);
  const [ralat, setRalat] = useState('');

  // Borang siar baharu.
  const [tajuk, setTajuk] = useState('');
  const [isi, setIsi] = useState('');
  const [pin, setPin] = useState(false);
  const [hantar, setHantar] = useState(false);

  const muat = useCallback(async () => {
    try {
      const hasil = await senaraiPengumuman(classId, { had: HAD_MUAT });
      setSenarai(hasil.senarai);
      setJumlah(hasil.jumlah);
      setRalat('');
    } catch {
      setRalat(t('pengumuman.gagalMuat'));
    } finally {
      setSedia(true);
    }
  }, [classId, t]);

  useEffect(() => {
    void muat();
    // Nama penulis: RPC sedia ada; pelajar mungkin mendapat senarai kosong
    // dan kad akan memaparkan "Pendidik" (fallback tiket bahagian B).
    petaNamaPenulis(classId).then((peta) => setNamaPeta(peta));
  }, [muat, classId]);

  const muatLagi = async () => {
    const terakhir = senarai[senarai.length - 1];
    if (!terakhir) return;
    try {
      const hasil = await senaraiPengumuman(classId, {
        had: HAD_MUAT,
        selepas: terakhir.created_at,
      });
      setSenarai((sediaSenarai) => [...sediaSenarai, ...hasil.senarai]);
    } catch {
      setRalat(t('pengumuman.gagalMuat'));
    }
  };

  const siarkan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isi.trim() || hantar) return;
    setHantar(true);
    setRalat('');
    try {
      await ciptaPengumuman(classId, { title: tajuk, body: isi, pinned: pin });
      setTajuk('');
      setIsi('');
      setPin(false);
      await muat();
    } catch {
      setRalat(t('pengumuman.gagalSimpan'));
    } finally {
      setHantar(false);
    }
  };

  const sunting = async (id: string, badan: { title?: string; body?: string }) => {
    try {
      const dikemaskini = await kemaskiniPengumuman(id, badan);
      setSenarai((senaraiSedia) =>
        senaraiSedia.map((p) => (p.id === id ? dikemaskini : p)),
      );
    } catch {
      setRalat(t('pengumuman.gagalSimpan'));
    }
  };

  const togolPin = async (id: string, pinBaharu: boolean) => {
    try {
      const dikemaskini = await kemaskiniPengumuman(id, { pinned: pinBaharu });
      setSenarai((senaraiSedia) =>
        senaraiSedia.map((p) => (p.id === id ? dikemaskini : p)),
      );
    } catch {
      setRalat(t('pengumuman.gagalPin'));
    }
  };

  const padam = async (id: string) => {
    try {
      await padamPengumuman(id);
      setSenarai((senaraiSedia) => senaraiSedia.filter((p) => p.id !== id));
      setJumlah((n) => Math.max(0, n - 1));
    } catch {
      setRalat(t('pengumuman.gagalPadam'));
    }
  };

  const adaLagi = senarai.length < jumlah;
  const isiKosong = isi.trim().length === 0;

  return (
    <Shell tabs={EDU_TABS}>
      <ClassShell classId={classId} current="announcements">
        <div className="pb-10">
          {ralat ? <Alert tone="danger" className="mb-4">{ralat}</Alert> : null}

          {/* Lajur kiri (utama) dan lajur kanan (maklumat); pada telefon
              lajur kanan turun ke bawah (grid 1 lajur). */}
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,800px)_320px]">
            <div>
              {/* Tajuk + cip kiraan. */}
              <div className="mb-4 flex items-center gap-2">
                <h1 className="text-xl font-bold text-ink-strong">
                  {t('pengumuman.tajukHalaman')}
                </h1>
                <span className="inline-flex items-center rounded-[8px] bg-[#f2ecff] px-2 py-0.5 text-[12px] font-semibold text-[#5a2bd6]">
                  {jumlah}
                </span>
              </div>

              {/* Kad borang siar baharu. */}
              <form
                onSubmit={siarkan}
                className="rounded-[14px] border border-kz-line bg-white p-5"
              >
                <p className="text-[15px] font-semibold text-ink-strong">
                  {t('pengumuman.borangTajuk')}
                </p>
                <div className="mt-4 grid gap-4">
                  <Field label={t('pengumuman.tajukLabel')} htmlFor="pengumuman-tajuk">
                    <Input
                      id="pengumuman-tajuk"
                      value={tajuk}
                      maxLength={HAD_TAJUK}
                      onChange={(e) => setTajuk(e.target.value)}
                      placeholder={t('pengumuman.tajukPlaceholder')}
                    />
                  </Field>
                  <div>
                    <Field label={t('pengumuman.isiLabel')} htmlFor="pengumuman-isi">
                      <Textarea
                        id="pengumuman-isi"
                        rows={5}
                        value={isi}
                        maxLength={HAD_ISI}
                        onChange={(e) => setIsi(e.target.value)}
                        placeholder={t('pengumuman.isiPlaceholder')}
                      />
                    </Field>
                    <p className="text-ink-faint text-xs">
                      {t('pengumuman.pembilang', { n: isi.length })}
                    </p>
                  </div>
                  <CheckRadio
                    label={t('pengumuman.pinDiAtas')}
                    checked={pin}
                    onChange={(e) => setPin(e.target.checked)}
                  />
                  <div>
                    <button
                      type="submit"
                      disabled={hantar || isiKosong}
                      className="inline-flex items-center gap-1.5 rounded-[10px] bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                    >
                      <Megaphone className="w-4 h-4" />
                      {t('pengumuman.siarkan')}
                    </button>
                  </div>
                </div>
              </form>

              {/* Senarai kad pengumuman. */}
              <div className="mt-6 grid gap-4">
                {sedia && senarai.length === 0 ? (
                  <div className="rounded-[14px] border border-dashed border-hairline p-8 text-center">
                    <p className="text-[15px] font-semibold text-ink-strong">
                      {t('pengumuman.kosongTajuk')}
                    </p>
                    <p className="mt-1 text-sm text-ink-muted">
                      {t('pengumuman.kosongAyat')}
                    </p>
                  </div>
                ) : (
                  senarai.map((p) => (
                    <KadPengumuman
                      key={p.id}
                      pengumuman={p}
                      namaPenulis={p.author_id ? namaPeta.get(p.author_id) ?? null : null}
                      bolehUrus
                      onSunting={sunting}
                      onTogolPin={togolPin}
                      onPadam={padam}
                    />
                  ))
                )}
              </div>

              {adaLagi && senarai.length > 0 ? (
                <button
                  type="button"
                  onClick={() => void muatLagi()}
                  className="mt-4 w-full rounded-[10px] border border-hairline px-4 py-2 text-sm font-semibold text-ink-muted hover:bg-canvas"
                >
                  {t('pengumuman.muatLagi')}
                </button>
              ) : null}
            </div>

            {/* Lajur kanan: kad maklumat. */}
            <aside className="bg-violet-50 border border-violet-200 rounded-[14px] p-4">
              <p className="text-[14px] font-semibold text-ink-strong">
                {t('pengumuman.maklumatTajuk')}
              </p>
              <ul className="mt-2 grid gap-2 text-[13px] text-ink">
                <li>{t('pengumuman.maklumat1')}</li>
                <li>{t('pengumuman.maklumat2')}</li>
                <li>{t('pengumuman.maklumat3')}</li>
                <li>{t('pengumuman.maklumat4')}</li>
              </ul>
            </aside>
          </div>
        </div>
      </ClassShell>
    </Shell>
  );
}
