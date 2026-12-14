'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import { laluanSerahanSah } from '@/lib/lti/destinasi';
import { sahkanSesiLti, supabase } from '@/lib/supabase';

type Serahan = { hashedToken: string; destinasi: string; userId: string; emel: string; nama: string | null };
type Pengesahan = { serahan: Serahan; semasa: { id: string; akaun: string } };

async function tebusSerahan(): Promise<Serahan> {
  const { hash, pathname, search } = window.location;
  if (hash) window.history.replaceState(window.history.state, '', pathname + search);
  const parameter = new URLSearchParams(hash.slice(1));
  const kod = parameter.get('kod');
  const lulus = parameter.get('lulus');
  if (!kod) throw new Error();

  const respons = await fetch('/api/lti/serahan', {
    method: 'POST', credentials: 'omit', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kod }),
  });
  if (!respons.ok) throw new Error();
  const { hashedToken, destinasi, userId, emel, nama } = await respons.json();
  if (typeof hashedToken !== 'string' || !hashedToken || !laluanSerahanSah(destinasi) ||
    typeof userId !== 'string' || !userId || typeof emel !== 'string' || !emel) throw new Error();
  // Sudah lulus: tunjuk markah dahulu, kemudian peserta teruskan ke aktiviti.
  const ke = lulus && /^(100|[1-9]?\d)$/.test(lulus)
    ? `/lti/sudah-lulus?${new URLSearchParams({ skor: lulus, ke: destinasi })}` : destinasi;
  return { hashedToken, destinasi: ke, userId, emel, nama: typeof nama === 'string' ? nama : null };
}

export default function MasukLti() {
  const router = useRouter();
  const { t } = useBahasa();
  const bermula = useRef(false);
  const [gagal, setGagal] = useState(false);
  const [batal, setBatal] = useState(false);
  const [pengesahan, setPengesahan] = useState<Pengesahan | null>(null);

  const masuk = useCallback(async (serahan: Serahan, disahkan?: string) => {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    const semasa = data.session?.user;
    if (semasa && semasa.id !== serahan.userId && semasa.id !== disahkan) {
      setPengesahan({ serahan, semasa: { id: semasa.id, akaun: semasa.email || semasa.phone || semasa.id } });
      return;
    }
    await sahkanSesiLti(serahan.hashedToken);
    router.replace(serahan.destinasi);
  }, [router]);

  useEffect(() => {
    if (bermula.current) return;
    bermula.current = true;
    void tebusSerahan().then(serahan => masuk(serahan)).catch(() => setGagal(true));
  }, [masuk]);

  function tukarAkaun() {
    if (!pengesahan) return;
    setPengesahan(null);
    void masuk(pengesahan.serahan, pengesahan.semasa.id).catch(() => setGagal(true));
  }

  return (
    <main className="mx-auto max-w-lg p-6">
      {pengesahan ? (
        <section aria-labelledby="lti-tukar" className="space-y-4 rounded-xl border border-violet-200 bg-violet-50 p-4">
          <h1 id="lti-tukar" className="font-semibold">{t('auth.ltiSwitchTitle')}</h1>
          <dl className="space-y-2 break-words">
            <div><dt className="font-medium">{t('auth.ltiCurrentAccount')}</dt><dd>{pengesahan.semasa.akaun}</dd></div>
            <div>
              <dt className="font-medium">{t('auth.ltiMoodleAccount')}</dt>
              <dd>{pengesahan.serahan.nama ? `${pengesahan.serahan.nama} (${pengesahan.serahan.emel})` : pengesahan.serahan.emel}</dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="rounded-lg border border-violet-200 bg-white px-4 py-2"
              onClick={() => { setPengesahan(null); setBatal(true); }}>{t('auth.ltiKeepAccount')}</button>
            <button type="button" className="rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-white"
              onClick={tukarAkaun}>{t('auth.ltiSwitchAccount')}</button>
          </div>
        </section>
      ) : (
        <p role={gagal ? 'alert' : 'status'} className="rounded-xl border border-violet-200 bg-violet-50 p-4">
          {t(gagal ? 'auth.ltiLaunchAgain' : batal ? 'auth.ltiSwitchCancelled' : 'auth.ltiSigningIn')}
        </p>
      )}
    </main>
  );
}
