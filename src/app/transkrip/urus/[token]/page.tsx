import { createClient } from '@supabase/supabase-js';
import { terjemah } from '@/lib/i18n';
import { BorangTarikBalik, type Keadaan } from './borang';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const metadata = {
  title: 'Urus pautan transkrip | Kuizen',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function HalamanUrus({ params }: { params: { token: string } }) {
  const token = params.token;
  const bentukSah = /^[0-9a-f]{32}$/.test(token);
  async function tarikBalik(_state: Keadaan, form: FormData): Promise<Keadaan> {
    'use server';
    if (!/^[0-9a-f]{32}$/.test(token) || form.get('confirm') !== 'true') return 'failed';
    const supa = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supa.rpc('qm_transcript_revoke_by_manage_token', { p_token: token });
    return error || data !== true ? 'failed' : 'revoked';
  }
  return (
    <main lang="ms" className="flex min-h-screen items-center justify-center bg-canvas p-4 sm:p-6">
      <article className="w-full max-w-md rounded-[14px] border border-kz-line border-t-4 border-t-emerald-700 bg-white p-5 shadow-sm sm:p-7">
        <h1 className="text-xl font-semibold text-ink-strong">{terjemah('ms', 'transkrip.manage')}</h1>
        <p lang="en" className="mt-1 text-sm text-ink-faint">{terjemah('en', 'transkrip.manage')}</p>
        {bentukSah ? <BorangTarikBalik action={tarikBalik} /> : (
          <p className="mt-5 text-sm text-ink-faint">{terjemah('ms', 'transkrip.missing')}</p>
        )}
      </article>
    </main>
  );
}

