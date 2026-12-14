'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import { supabase } from '@/lib/supabase';

type Jenis = 'kuiz' | 'aktiviti' | 'portfolio';
type Item = { jenis: Jenis; id: string; tajuk: string; kod: string };
type Kelas = { id: string; nama: string; item: Item[] };
type Senarai = { dipaut: boolean; kelas: Kelas[] };
type Ralat = 'auth.ltiPickExpired' | 'auth.ltiPickForbidden' | 'auth.ltiPickFailed';

const labelJenis = {
  kuiz: 'auth.ltiTypeQuiz', aktiviti: 'auth.ltiTypeActivity', portfolio: 'auth.ltiTypePortfolio',
} as const;
const kotak = 'rounded-xl border border-violet-200 bg-violet-50 p-4';

function ralatStatus(status: number): Ralat {
  if (status === 401 || status === 410) return 'auth.ltiPickExpired';
  return status === 403 ? 'auth.ltiPickForbidden' : 'auth.ltiPickFailed';
}

async function pengepala(): Promise<Record<string, string>> {
  const token = (await supabase.auth.getSession()).data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function kumpulIkutKod(item: Item[]) {
  const kumpulan = new Map<string, Item[]>();
  for (const satu of item) kumpulan.set(satu.kod, [...(kumpulan.get(satu.kod) ?? []), satu]);
  return Array.from(kumpulan);
}

export default function PilihLti() {
  const { t } = useBahasa();
  const sesi = useSearchParams().get('sesi');
  const [senarai, setSenarai] = useState<Senarai | null>(null);
  const [ralat, setRalat] = useState<Ralat | null>(null);
  const [sahkan, setSahkan] = useState<{ item: Item; kelas: string } | null>(null);
  const [menghantar, setMenghantar] = useState(false);

  useEffect(() => {
    if (!sesi) return;
    let batal = false;
    void (async () => {
      try {
        const respons = await fetch(`/api/lti/deeplink?${new URLSearchParams({ sesi })}`, {
          headers: await pengepala(), credentials: 'omit', cache: 'no-store',
        });
        if (!respons.ok) {
          if (!batal) setRalat(ralatStatus(respons.status));
          return;
        }
        const data: Senarai = await respons.json();
        if (!batal) setSenarai(data);
      } catch {
        if (!batal) setRalat('auth.ltiPickFailed');
      }
    })();
    return () => { batal = true; };
  }, [sesi]);

  async function hantar(item: Item) {
    setSahkan(null);
    setMenghantar(true);
    try {
      const respons = await fetch('/api/lti/deeplink', {
        method: 'POST', credentials: 'omit', cache: 'no-store',
        headers: { ...await pengepala(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ sesi, id: item.id, jenis: item.jenis === 'kuiz' ? 'kuiz' : 'aktiviti' }),
      });
      if (!respons.ok) {
        setRalat(ralatStatus(respons.status));
        return;
      }
      // Ambil borang sahaja daripada respons pelayan, kemudian hantar ke Moodle.
      const borang = new DOMParser().parseFromString(await respons.text(), 'text/html').querySelector('form');
      if (!borang) throw new Error();
      const salinan = document.importNode(borang, true);
      salinan.hidden = true;
      document.body.appendChild(salinan);
      salinan.submit();
    } catch {
      setRalat('auth.ltiPickFailed');
    }
  }

  if (!sesi) return (
    <main className="mx-auto max-w-lg p-6">
      <p className={kotak}>{t('auth.ltiCourseUnlinked')} {t('auth.ltiPickHowTo')}</p>
    </main>
  );

  if (ralat || menghantar || !senarai) return (
    <main className="mx-auto max-w-lg p-6">
      <p role={ralat ? 'alert' : 'status'} className={kotak}>
        {t(ralat ?? (menghantar ? 'auth.ltiPickSending' : 'auth.ltiPickLoading'))}
      </p>
    </main>
  );

  return (
    <main className="mx-auto max-w-lg space-y-4 p-6">
      <h1 className="text-xl font-semibold">{t('auth.ltiPickTitle')}</h1>
      {!senarai.dipaut && <p className={kotak}>{t('auth.ltiPickLinkNote')}</p>}
      {senarai.kelas.map(kelas => (
        <section key={kelas.id} className="space-y-2">
          <h2 className="break-words font-semibold">{kelas.nama}</h2>
          {!kelas.item.length && <p className={kotak}>{t('auth.ltiPickEmpty')}</p>}
          {kumpulIkutKod(kelas.item).map(([kod, item]) => (
            <div key={kod} className="space-y-1">
              <h3 className="text-sm font-medium text-violet-700">{kod}</h3>
              <ul className="space-y-1">
                {item.map(satu => (
                  <li key={satu.id}>
                    <button type="button" className="w-full rounded-lg border border-violet-200 px-4 py-2 text-left"
                      onClick={() => senarai.dipaut ? void hantar(satu) : setSahkan({ item: satu, kelas: kelas.nama })}>
                      <span className="block break-words">{satu.tajuk}</span>
                      <span className="text-sm opacity-70">{t(labelJenis[satu.jenis])}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
      {sahkan && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-xl bg-white p-4 text-gray-900">
            <p className="break-words font-semibold">{sahkan.item.tajuk} · {sahkan.kelas}</p>
            <p>{t('auth.ltiPickLinkNote')}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="rounded-lg border border-violet-200 px-4 py-2"
                onClick={() => setSahkan(null)}>{t('auth.ltiPickCancel')}</button>
              <button type="button" className="rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-white"
                onClick={() => void hantar(sahkan.item)}>{t('auth.ltiPickConfirm')}</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
