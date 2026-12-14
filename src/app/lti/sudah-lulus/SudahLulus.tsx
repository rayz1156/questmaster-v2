'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import { laluanSerahanSah } from '@/lib/lti/destinasi';

// Paparan sahaja: markah yang dihantar ke Moodle dibaca di pelayan, bukan daripada URL ini.
export default function SudahLulus() {
  const { t } = useBahasa();
  const parameter = useSearchParams();
  const skor = parameter.get('skor') ?? '';
  const ke = parameter.get('ke');

  return (
    <main className="mx-auto max-w-lg p-6">
      <section className="space-y-4 rounded-xl border border-violet-200 bg-violet-50 p-4">
        <h1 className="font-semibold">
          {t('auth.ltiAlreadyPassed')}{/^(100|[1-9]?\d)$/.test(skor) ? `: ${skor}/100` : ''}
        </h1>
        <Link href={laluanSerahanSah(ke) ? ke : '/'}
          className="inline-block rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-white">
          {t('auth.ltiContinueKuizen')}
        </Link>
      </section>
    </main>
  );
}
