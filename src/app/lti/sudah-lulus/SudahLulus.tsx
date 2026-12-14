'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import { laluanSerahanSah } from '@/lib/lti/destinasi';
import { supabase } from '@/lib/supabase';

// Paparan sahaja. Markah dibaca daripada pelayan; URL hanya membawa kod topik dan destinasi.
export default function SudahLulus() {
  const { t } = useBahasa();
  const parameter = useSearchParams();
  const topik = parameter.get('topik') ?? '';
  const ke = parameter.get('ke');
  const [markah, setMarkah] = useState<number | null>(null);

  useEffect(() => {
    let aktif = true;
    void (async () => {
      const token = (await supabase.auth.getSession()).data.session?.access_token;
      if (!token || !topik) return;
      const respons = await fetch(`/api/lti/sudah-lulus?${new URLSearchParams({ topik })}`, {
        headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
      });
      if (!respons.ok) return;
      const hasil = await respons.json();
      if (aktif && typeof hasil.markah === 'number') setMarkah(hasil.markah);
    })().catch(() => {});
    return () => { aktif = false; };
  }, [topik]);

  return (
    <main className="mx-auto max-w-lg p-6">
      <section className="space-y-4 rounded-xl border border-violet-200 bg-violet-50 p-4">
        <h1 className="font-semibold">
          {t('auth.ltiAlreadyPassed')}{markah === null ? '' : `: ${markah}/100`}
        </h1>
        <Link href={laluanSerahanSah(ke) ? ke : '/'}
          className="inline-block rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-white">
          {t('auth.ltiContinueKuizen')}
        </Link>
      </section>
    </main>
  );
}
