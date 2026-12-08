import { createClient } from '@supabase/supabase-js';
import { terjemah, type KunciKamus } from '@/lib/i18n';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';
export const metadata = {
  title: 'Transkrip Kemahiran AI | Kuizen',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

type Awam = {
  participant_name: string; course_name: string; course_date: string;
  achieved_skills: { label: string; level: string }[]; status: string;
};

function Label({ k }: { k: KunciKamus }) {
  return (
    <span className="text-ink-faint">
      {terjemah('ms', k)} <span lang="en" className="ml-1 text-xs">/ {terjemah('en', k)}</span>
    </span>
  );
}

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
    return (
      <main lang="ms" className="flex min-h-screen items-center justify-center bg-canvas p-4">
        <article className="w-full max-w-md rounded-[14px] border border-kz-line bg-white p-6 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-ink-strong">{terjemah('ms', 'transkrip.missing')}</h1>
          <p lang="en" className="mt-2 text-sm text-ink-faint">{terjemah('en', 'transkrip.missing')}</p>
        </article>
      </main>
    );
  }
  const masa = new Date(rekod.course_date);
  const tarikh = Number.isFinite(masa.valueOf())
    ? masa.toLocaleDateString('ms-MY', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : rekod.course_date;
  return (
    <main lang="ms" className="flex min-h-screen items-center justify-center bg-canvas p-4 sm:p-6">
      <article className="w-full max-w-md overflow-hidden rounded-[14px] border border-kz-line bg-white shadow-sm">
        <div className="border-t-4 border-emerald-700 p-5 sm:p-7">
          <p className="text-sm font-medium text-ink-faint">{terjemah('ms', 'transkrip.title')}</p>
          <p className="mt-3 inline-flex rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
            {terjemah('ms', 'transkrip.valid')} <span lang="en" className="ml-1">/ {terjemah('en', 'transkrip.valid')}</span>
          </p>
          <h1 className="mt-4 break-words text-2xl font-semibold text-ink-strong">{rekod.participant_name}</h1>
          <dl className="mt-5 space-y-4 border-t border-kz-line pt-4 text-sm">
            <div>
              <dt><Label k="transkrip.course" /></dt>
              <dd className="mt-0.5 break-words font-medium text-ink-strong">{rekod.course_name}</dd>
            </div>
            {tarikh && (
              <div>
                <dt><Label k="transkrip.date" /></dt>
                <dd className="mt-0.5 text-ink-strong">{tarikh}</dd>
              </div>
            )}
          </dl>
          {rekod.achieved_skills.length > 0 && (
            <section className="mt-5 border-t border-kz-line pt-4">
              <h2 className="text-sm font-semibold"><Label k="transkrip.skills" /></h2>
              <ul className="mt-3 space-y-2 text-sm">
                {rekod.achieved_skills.map((s, i) => (
                  <li key={i} className="break-words rounded-lg bg-emerald-50 px-3 py-2 text-emerald-950">
                    <span className="font-medium">{s.label}</span>
                    <span className="mt-0.5 block text-xs text-emerald-800">{s.level}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </article>
    </main>
  );
}

