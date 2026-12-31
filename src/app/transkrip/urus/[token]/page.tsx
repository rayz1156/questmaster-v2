import { createClient } from '@supabase/supabase-js';
import { terjemah } from '@/lib/i18n';
import { BingkaiTranskrip } from '../../rupa';
import { BorangTarikBalik, type Keadaan } from './borang';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const metadata = {
  title: 'Urus pautan transkrip',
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
    <BingkaiTranskrip tajuk="Transkrip Kuizen" kepala={(
      <>
        <h1 className="mb-1 mt-2 text-[25px] font-bold leading-tight">{terjemah('ms', 'transkrip.manage')}</h1>
        <p lang="en" className="text-sm text-slate-300">{terjemah('en', 'transkrip.manage')}</p>
      </>
    )}>
      {bentukSah ? <BorangTarikBalik action={tarikBalik} /> : (
        <p className="text-sm text-[#526071]">{terjemah('ms', 'transkrip.missing')}</p>
      )}
    </BingkaiTranskrip>
  );
}
