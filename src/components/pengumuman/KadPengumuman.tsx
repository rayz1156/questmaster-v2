'use client';

/**
 * Kad pengumuman kelas (KZ-056), dipakai pendidik dan pelajar.
 *
 * Pautan dalam isi dirender melalui pecahPautan menjadi <a> biasa
 * (target="_blank" rel="noopener noreferrer"); TIDAK sekali-kali
 * dangerouslySetInnerHTML. Menu "..." (Sunting, Pin/Nyahpin, Padam)
 * hanya dipapar bila bolehUrus, iaitu halaman pendidik.
 */
import { useState } from 'react';
import { MoreHorizontal, Pencil, Pin, PinOff, Trash2 } from 'lucide-react';
import { Dropdown, Input, Textarea } from '@/components/ui';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import { useBahasa, type FungsiT } from '@/lib/i18n/BahasaProvider';
import { LOKAL, type Bahasa } from '@/lib/i18n';
import { pecahPautan, type Pengumuman } from '@/lib/pengumuman';

/** Masa relatif ringkas; tarikh penuh bila melepasi seminggu. */
function masaRingkas(iso: string, bahasa: Bahasa, t: FungsiT): string {
  const masa = new Date(iso).getTime();
  if (Number.isNaN(masa)) return '';
  const saat = Math.max(0, (Date.now() - masa) / 1000);
  if (saat < 60) return t('pengumuman.masaBaru');
  if (saat < 3600) return t('pengumuman.masaMin', { n: Math.floor(saat / 60) });
  if (saat < 86400) return t('pengumuman.masaJam', { n: Math.floor(saat / 3600) });
  if (saat < 7 * 86400) return t('pengumuman.masaHari', { n: Math.floor(saat / 86400) });
  return new Date(iso).toLocaleDateString(LOKAL[bahasa]);
}

export default function KadPengumuman({
  pengumuman,
  namaPenulis,
  bolehUrus = false,
  baharu = false,
  onSunting,
  onTogolPin,
  onPadam,
}: {
  pengumuman: Pengumuman;
  /** Nama penulis; null bila tiada (author_id null atau bukan pendidik). */
  namaPenulis: string | null;
  /** Papar menu "..." (pendidik sahaja). */
  bolehUrus?: boolean;
  /** Cip "Baharu" bagi pengumuman kurang 7 hari (paparan pelajar). */
  baharu?: boolean;
  onSunting?: (id: string, isi: { title?: string; body?: string }) => Promise<void> | void;
  onTogolPin?: (id: string, pinned: boolean) => Promise<void> | void;
  onPadam?: (id: string) => Promise<void> | void;
}) {
  const { t, bahasa } = useBahasa();
  const confirm = useConfirm();
  const [menyunting, setMenyunting] = useState(false);
  const [tajukSunting, setTajukSunting] = useState(pengumuman.title ?? '');
  const [isiSunting, setIsiSunting] = useState(pengumuman.body);
  const [sibuk, setSibuk] = useState(false);

  const nama = namaPenulis ?? t('pengumuman.penulisLalai');
  const inisial = (nama.trim()[0] ?? '?').toUpperCase();

  const simpanSunting = async () => {
    if (!onSunting) return;
    if (!isiSunting.trim()) return; // isi kosong tidak boleh disimpan
    setSibuk(true);
    try {
      await onSunting(pengumuman.id, { title: tajukSunting, body: isiSunting });
      setMenyunting(false);
    } finally {
      setSibuk(false);
    }
  };

  const mulaPadam = async () => {
    if (!onPadam) return;
    if (!(await confirm({
      title: t('pengumuman.padamTanya'),
      description: t('pengumuman.padamAyat'),
      tone: 'danger',
    }))) {
      return;
    }
    setSibuk(true);
    try {
      await onPadam(pengumuman.id);
    } finally {
      setSibuk(false);
    }
  };

  const segmen = pecahPautan(pengumuman.body);

  return (
    <article className="rounded-[14px] border border-kz-line bg-white p-5">
      {/* Kepala: avatar inisial, nama, cip pendidik, masa, cip dipin, menu. */}
      <header className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f2ecff] text-[15px] font-bold text-[#5a2bd6]"
        >
          {inisial}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[14px] font-semibold text-ink-strong">{nama}</span>
            <span className="inline-flex items-center rounded-[8px] bg-[#f2ecff] px-2 py-0.5 text-[11px] font-semibold text-[#5a2bd6]">
              {t('pengumuman.cipPenulis')}
            </span>
            {pengumuman.pinned ? (
              <span className="inline-flex items-center rounded-[8px] bg-[#FEF6E7] px-2 py-0.5 text-[11px] font-semibold text-[#8A6100]">
                {t('pengumuman.dipin')}
              </span>
            ) : null}
            {baharu ? (
              <span className="inline-flex items-center rounded-[8px] bg-[#f2ecff] px-2 py-0.5 text-[11px] font-semibold text-[#5a2bd6]">
                {t('pengumuman.baharu')}
              </span>
            ) : null}
          </div>
          <p className="text-ink-faint text-xs">
            {masaRingkas(pengumuman.created_at, bahasa, t)}
          </p>
        </div>
        {bolehUrus ? (
          <Dropdown
            items={[
              {
                label: t('pengumuman.sunting'),
                icon: <Pencil className="w-4 h-4" />,
                onSelect: () => {
                  setTajukSunting(pengumuman.title ?? '');
                  setIsiSunting(pengumuman.body);
                  setMenyunting(true);
                },
              },
              {
                label: pengumuman.pinned ? t('pengumuman.nyahpin') : t('pengumuman.pin'),
                icon: pengumuman.pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />,
                onSelect: () => void onTogolPin?.(pengumuman.id, !pengumuman.pinned),
              },
              {
                label: t('pengumuman.padam'),
                icon: <Trash2 className="w-4 h-4" />,
                danger: true,
                onSelect: () => void mulaPadam(),
              },
            ]}
            label={t('pengumuman.menuAria')}
            trigger={({ open, toggle }) => (
              <button
                type="button"
                onClick={toggle}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-label={t('pengumuman.menuAria')}
                className="shrink-0 inline-flex h-9 w-9 items-center justify-center rounded-[10px] text-ink-faint hover:bg-canvas hover:text-ink"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            )}
          />
        ) : null}
      </header>

      {menyunting ? (
        /* Borang sunting sebaris: tajuk, isi, Simpan, Batal. */
        <div className="mt-4 grid gap-3">
          <Input
            value={tajukSunting}
            maxLength={120}
            placeholder={t('pengumuman.tajukPlaceholder')}
            aria-label={t('pengumuman.tajukLabel')}
            onChange={(e) => setTajukSunting(e.target.value)}
          />
          <Textarea
            rows={5}
            value={isiSunting}
            maxLength={2000}
            placeholder={t('pengumuman.isiPlaceholder')}
            aria-label={t('pengumuman.isiLabel')}
            onChange={(e) => setIsiSunting(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void simpanSunting()}
              disabled={sibuk || !isiSunting.trim()}
              className="rounded-[10px] bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {t('pengumuman.simpan')}
            </button>
            <button
              type="button"
              onClick={() => setMenyunting(false)}
              disabled={sibuk}
              className="rounded-[10px] border border-hairline px-4 py-2 text-sm font-semibold text-ink-muted hover:bg-canvas"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3">
          {pengumuman.title ? (
            <h3 className="text-base font-semibold text-ink-strong">{pengumuman.title}</h3>
          ) : null}
          {/* Pautan dirender sebagai <a> biasa; tidak pernah HTML mentah. */}
          <p className="text-sm text-ink-muted whitespace-pre-wrap break-words">
            {segmen.map((s, i) =>
              s.jenis === 'pautan' ? (
                <a
                  key={i}
                  href={s.nilai}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brand-purple underline"
                >
                  {s.nilai}
                </a>
              ) : (
                <span key={i}>{s.nilai}</span>
              ),
            )}
          </p>
        </div>
      )}
    </article>
  );
}
