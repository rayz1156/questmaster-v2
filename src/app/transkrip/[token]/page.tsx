import { createClient } from '@supabase/supabase-js';
import { terjemah } from '@/lib/i18n';
import { BingkaiTranskrip, TandaSemak } from '../rupa';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const metadata = {
  title: 'Pengesahan Transkrip',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

type Awam = {
  participant_name: string; course_name: string; course_date: string;
  achieved_skills: { label: string; level: string }[]; status: string; version?: number;
};

export default async function HalamanTranskrip({ params }: { params: { token: string } }) {
  let rekod: Awam | undefined;
  if (/^[0-9a-f]{32}$/.test(params.token)) {
    const supa = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data } = await supa.rpc('qm_verify_transcript', { p_token: params.token });
    rekod = data?.[0] as Awam | undefined;
  }
  if (!rekod || rekod.status !== 'valid') {
    return <BingkaiTranskrip kepala={(
      <>
        <h1 className="mb-1 mt-2 text-[25px] font-bold leading-tight">{terjemah('ms', 'transkrip.missing')}</h1>
        <p lang="en" className="text-sm text-slate-300">{terjemah('en', 'transkrip.missing')}</p>
      </>
    )} />;
  }
  // Versi 2 menyimpan julat tarikh sedia papar; jangan huraikan sebagai Date.
  const pencapaian = rekod.version === 2;
  const masa = new Date(rekod.course_date);
  const tarikh = !pencapaian && Number.isFinite(masa.valueOf())
    ? masa.toLocaleDateString('ms-MY', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : rekod.course_date;
  return (
    <BingkaiTranskrip sah pencapaian={pencapaian} kepala={(
      <>
        <h1 className="mt-[6px] break-words text-[32px] font-bold leading-[1.15]">{rekod.participant_name}</h1>
        <p className="mt-[5px] break-words text-[15px] leading-[22px] text-slate-200">{rekod.course_name}</p>
        {tarikh && <p className="mt-1 text-[13px] leading-5 text-[#AAB6C8]">{tarikh}</p>}
      </>
    )}>
      {rekod.achieved_skills.length > 0 && (
        <section aria-labelledby="kemahiran-transkrip">
          <h2 id="kemahiran-transkrip" className="text-[19px] font-bold leading-6">{terjemah('ms', 'transkrip.skills')}</h2>
          <div aria-hidden="true" className="relative mb-[19px] mt-[9px] h-px bg-[#0A1628]">
            <span className="absolute left-0 top-[-1px] h-[3px] w-[50px] bg-[#D4AF37]" />
          </div>
          <ul className="space-y-3">
            {rekod.achieved_skills.map((s, i) => (
              <li key={i} className="flex min-h-[122px] items-center gap-[14px] border-l-4 border-[#047857] bg-[#F2F6F4] px-[14px] py-4">
                <TandaSemak />
                <div className="min-w-0 break-words">
                  <p className="text-lg font-bold leading-[1.22]">{s.label}</p>
                  <span className="mt-[9px] inline-block border border-[#047857] bg-white px-2.5 py-0.5 text-[13px] font-bold text-[#047857]">
                    {s.level}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </BingkaiTranskrip>
  );
}
