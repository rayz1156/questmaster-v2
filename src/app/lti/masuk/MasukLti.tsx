'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { en } from '@/lib/i18n/kamus/en';
import { laluanSerahanSah } from '@/lib/lti/destinasi';
import { setRememberMe, supabase } from '@/lib/supabase';

export default function MasukLti() {
  const router = useRouter();
  const bermula = useRef(false);
  const [gagal, setGagal] = useState(false);

  useEffect(() => {
    if (bermula.current) return;
    bermula.current = true;

    async function masuk() {
      const { hash, pathname, search } = window.location;
      if (hash) window.history.replaceState(window.history.state, '', pathname + search);
      const kod = new URLSearchParams(hash.slice(1)).get('kod');
      if (!kod) throw new Error();

      const respons = await fetch('/api/lti/serahan', {
        method: 'POST', credentials: 'omit', cache: 'no-store',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kod }),
      });
      if (!respons.ok) throw new Error();
      const { hashedToken, destinasi } = await respons.json();
      if (typeof hashedToken !== 'string' || !hashedToken || !laluanSerahanSah(destinasi)) throw new Error();

      setRememberMe(true);
      const { data, error } = await supabase.auth.verifyOtp({ token_hash: hashedToken, type: 'magiclink' });
      if (error || !data.session || !window.localStorage.getItem('qm-auth')) throw new Error();
      router.replace(destinasi);
    }

    void masuk().catch(() => setGagal(true));
  }, [router]);

  return (
    <main className="mx-auto max-w-lg p-6" lang="en">
      <p role={gagal ? 'alert' : 'status'} className="rounded-xl border border-violet-200 bg-violet-50 p-4">
        {gagal ? en.auth.ltiLaunchAgain : en.auth.ltiSigningIn}
      </p>
    </main>
  );
}
