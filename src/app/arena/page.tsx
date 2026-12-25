'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useBahasa } from '@/lib/i18n/BahasaProvider';

const ABJAD = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Kod: huruf besar, hanya aksara sah, maks 6
function bersihKod(v: string): string {
  return v
    .toUpperCase()
    .split('')
    .filter((c) => ABJAD.includes(c))
    .join('')
    .slice(0, 6);
}

export default function ArenaJoinPage() {
  const router = useRouter();
  const { t } = useBahasa();
  const [kod, setKod] = useState('');
  const [kodTidakSah, setKodTidakSah] = useState(false);

  useEffect(() => {
    // isi kod daripada ?code= jika ada
    try {
      const k = new URLSearchParams(window.location.search).get('code');
      if (k) setKod(bersihKod(k));
    } catch {
      /* abaikan */
    }
  }, []);

  function masuk(e: FormEvent) {
    e.preventDefault();
    if (kod.length !== 6) {
      setKodTidakSah(true);
      return;
    }
    // Halaman sesi menentukan borang, keahlian dan sambungan semula.
    router.push('/arena/' + kod);
  }

  return (
    <main className="min-h-screen bg-gradient-to-b from-indigo-600 to-violet-700 px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <h1 className="text-center text-3xl font-black text-white">Kuizen Arena</h1>
        <p className="mt-1 text-center text-indigo-100">{t('live.join.enterCode')}</p>

        <form onSubmit={masuk} className="mt-6 space-y-5 rounded-2xl bg-white p-5 shadow-xl">
          <div>
            <label htmlFor="kod" className="text-sm font-semibold text-slate-700">
              {t('arena.joinCode')}
            </label>
            <input
              id="kod"
              value={kod}
              onChange={(e) => {
                setKod(bersihKod(e.target.value));
                setKodTidakSah(false);
              }}
              aria-invalid={kodTidakSah}
              aria-describedby={kodTidakSah ? 'ralat-kod' : undefined}
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              placeholder="ABC234"
              className="mt-1 w-full rounded-xl border-2 border-slate-200 px-4 py-4 text-center font-mono text-3xl font-bold uppercase tracking-[0.3em] focus:border-indigo-600 focus:outline-none"
            />
          </div>

          {kodTidakSah && (
            <p id="ralat-kod" role="alert" className="rounded-lg bg-rose-50 p-3 text-sm font-medium text-rose-700">
              {t('live.join.codeLength')}
            </p>
          )}

          <button
            type="submit"
            className="w-full rounded-xl bg-indigo-600 py-4 text-xl font-bold text-white shadow hover:bg-indigo-700"
          >
            {t('live.join.enter')}
          </button>
        </form>
      </div>
    </main>
  );
}
