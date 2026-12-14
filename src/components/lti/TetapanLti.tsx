'use client';

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Copy, Link2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import type { KunciKamus } from '@/lib/i18n';
import type { PlatformLti } from '@/lib/lti/admin-input';

type Contexts = {
  contexts: { id: string; title: string | null; label: string | null; class_id: string | null; platform: string }[];
  classes: { id: string; name: string }[];
};
type Topic = { topic_code: string; tempoh_sah_hari: number | null; ikut_umum: boolean };
type Moodle = { loginUrl: string; launchUrl: string; deepLinkUrl: string; jwksUrl: string };
type Platforms = { platforms: PlatformLti[]; moodle: Moodle | null };
type Data = Contexts & { topics: Topic[] } & Partial<Platforms>;
type Mutasi = (path: string, method: string, body: unknown) => Promise<void>;

const input = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus:border-violet-500 focus:outline-violet-500';
const utama = 'rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const sekunder = 'rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm font-semibold text-violet-800 disabled:opacity-50';
const ralat: Record<string, KunciKamus> = {
  auth: 'ltiAdmin.auth', forbidden: 'ltiAdmin.forbidden', input: 'ltiAdmin.invalid',
  conflict: 'ltiAdmin.conflict', missing: 'ltiAdmin.missing',
};

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('auth');
  const response = await fetch('/api/admin/lti/' + path, {
    method,
    headers: { Authorization: 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.code ?? 'failure');
  return result;
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-violet-200 bg-violet-50 p-4 sm:p-6">
      <h2 className="mb-4 text-lg font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

function Medan({ label, children }: { label: string; children: ReactNode }) {
  return <label className="grid gap-1 text-sm font-medium text-slate-800">{label}{children}</label>;
}

const urlPlatform = [
  ['auth_login_url', 'ltiAdmin.platformLogin'],
  ['auth_token_url', 'ltiAdmin.platformToken'],
  ['jwks_url', 'ltiAdmin.platformJwks'],
] as const;

function BorangPlatform({ platform, busy, mutasi }: { platform?: PlatformLti; busy: boolean; mutasi: Mutasi }) {
  const { t } = useBahasa();

  function hantar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const status = submitter?.value;
    const deployments = String(data.get('deployment_ids') ?? '').split(/\r?\n/).map((id) => id.trim()).filter(Boolean);
    const deployment_ids = platform && deployments.join('\n') === platform.deployment_ids.join('\n') ? undefined : deployments;
    const urls = Object.fromEntries(urlPlatform.map(([medan]) => [medan, data.get(medan) || null]));
    if (!platform) {
      void mutasi('platforms', 'POST', { ...urls, issuer: data.get('issuer'), client_id: data.get('client_id'), deployment_ids });
      return;
    }
    const changes = Object.fromEntries(urlPlatform.filter(([medan]) => urls[medan] !== platform[medan]).map(([medan]) => [medan, urls[medan]]));
    void mutasi('platforms/' + platform.id, 'PATCH', status === 'nyahaktif'
      ? { status, dikemas_pada: platform.dikemas_pada }
      : { ...changes, deployment_ids, status: status || undefined, dikemas_pada: platform.dikemas_pada });
  }

  return (
    <form className="mt-3 grid gap-3" onSubmit={hantar}>
      {!platform && <div className="grid gap-3 md:grid-cols-2">
        <Medan label={t('ltiAdmin.issuer')}><input className={input} name="issuer" type="url" maxLength={2048} required /></Medan>
        <Medan label={t('ltiAdmin.client')}><input className={input} name="client_id" maxLength={255} required /></Medan>
      </div>}
      <Medan label={t('ltiAdmin.deployments')}>
        <textarea className={input} name="deployment_ids" rows={2} defaultValue={platform?.deployment_ids.join('\n')} />
      </Medan>
      <div className="grid gap-3 lg:grid-cols-3">
        {urlPlatform.map(([medan, label]) => (
          <Medan key={medan} label={t(label)}>
            <input className={input} type="url" name={medan} maxLength={2048} defaultValue={platform?.[medan] ?? ''} />
          </Medan>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={utama} disabled={busy}>{t(platform ? 'ltiAdmin.save' : 'ltiAdmin.create')}</button>
        {platform?.status === 'menunggu' && <button className={sekunder} value="aktif" disabled={busy}>{t('ltiAdmin.approve')}</button>}
        {platform && platform.status !== 'nyahaktif' && (
          <button className={sekunder} value="nyahaktif" formNoValidate disabled={busy}>{t('ltiAdmin.deactivate')}</button>
        )}
      </div>
    </form>
  );
}

function KonfigurasiMoodle({ moodle }: { moodle: Moodle | null }) {
  const { t } = useBahasa();
  const [maklum, setMaklum] = useState<KunciKamus | null>(null);
  const rows = moodle ? [
    ['ltiAdmin.toolUrl', moodle.launchUrl],
    ['ltiAdmin.loginUrl', moodle.loginUrl],
    ['ltiAdmin.redirect', moodle.launchUrl + '\n' + moodle.deepLinkUrl],
    ['ltiAdmin.jwksUrl', moodle.jwksUrl],
    ['ltiAdmin.container', t('ltiAdmin.newWindow')],
  ] as const : [];

  return (
    <Panel title={t('ltiAdmin.moodle')}>
      {!moodle && <p className="text-sm">{t('ltiAdmin.moodleMissing')}</p>}
      <dl className="space-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="grid gap-2 rounded-lg bg-white p-3 md:grid-cols-[12rem_minmax(0,1fr)_auto] md:items-center">
            <dt className="text-sm font-medium">{t(label)}</dt>
            <dd className="whitespace-pre-line break-all font-mono text-xs text-slate-800">{value}</dd>
            <dd><button type="button" className={sekunder} aria-label={t('ltiAdmin.copyField', { field: t(label) })} onClick={async () => {
              try {
                await navigator.clipboard.writeText(value);
                setMaklum('ltiAdmin.copied');
              } catch {
                setMaklum('ltiAdmin.copyFailed');
              }
            }}><Copy className="mr-1 inline h-4 w-4" />{t('ltiAdmin.copy')}</button></dd>
          </div>
        ))}
      </dl>
      {maklum && <p role="status" className="mt-2 text-sm">{t(maklum)}</p>}
    </Panel>
  );
}

function BorangTopik({ topic, classId, busy, mutasi }: { topic?: Topic; classId?: string; busy: boolean; mutasi: Mutasi }) {
  const { t } = useBahasa();
  return (
    <form className="flex flex-wrap items-end gap-3 rounded-lg bg-white p-3" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const ambilUmum = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === 'umum';
      const hari = data.get('days');
      void mutasi('topic-settings', 'PUT', {
        class_id: classId ?? null, topic_code: topic?.topic_code ?? data.get('topic'),
        tempoh_sah_hari: ambilUmum || hari === '' ? null : Number(hari), ikut_umum: ambilUmum,
      });
    }}>
      {topic ? <div className="min-w-32 self-center font-mono text-sm">
        {topic.topic_code}
        {topic.ikut_umum && <p className="font-sans text-xs text-slate-600">{t('ltiAdmin.inherited')}</p>}
      </div> : <Medan label={t('ltiAdmin.topicCode')}><input className={input} name="topic" required maxLength={64} /></Medan>}
      <Medan label={t('ltiAdmin.days')}><input className={input} name="days" type="number" min={1} max={2147483647} step={1}
        defaultValue={topic?.tempoh_sah_hari ?? ''} placeholder={t('ltiAdmin.unlimited')} /></Medan>
      <button className={utama} disabled={busy}>{t('ltiAdmin.save')}</button>
      {classId && topic && !topic.ikut_umum && (
        <button className={sekunder} value="umum" formNoValidate disabled={busy}>{t('ltiAdmin.useGlobal')}</button>
      )}
    </form>
  );
}

export default function TetapanLti({ classId }: { classId?: string }) {
  const { t } = useBahasa();
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<KunciKamus | null>(null);
  const [revision, setRevision] = useState(0);

  const baca = useCallback(async (): Promise<Data> => {
    const query = classId ? '?class_id=' + encodeURIComponent(classId) : '';
    const [courses, validity, platforms] = await Promise.all([
      api<Contexts>('contexts' + query),
      api<{ topics: Topic[] }>('topic-settings' + query),
      classId ? Promise.resolve({}) : api<Platforms>('platforms'),
    ]);
    return { ...courses, ...validity, ...platforms };
  }, [classId]);

  useEffect(() => {
    let aktif = true;
    void baca().then((next) => { if (aktif) setData(next); }, (err: Error) => {
      if (aktif) setStatus(ralat[err.message] ?? 'ltiAdmin.failure');
    });
    return () => { aktif = false; };
  }, [baca]);

  const mutasi: Mutasi = async (path, method, body) => {
    if (busy) return;
    setBusy(true);
    setStatus(null);
    try {
      await api(path, method, body);
    } catch (err) {
      setStatus(err instanceof Error ? ralat[err.message] ?? 'ltiAdmin.failure' : 'ltiAdmin.failure');
      setBusy(false);
      return;
    }

    try {
      setData(await baca());
      setRevision((value) => value + 1);
      setStatus('ltiAdmin.saved');
    } catch {
      setStatus('ltiAdmin.reloadFailed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 text-slate-900">
      <h1 className="flex items-center gap-2 text-2xl font-bold"><Link2 className="h-6 w-6 text-violet-700" />{t('ltiAdmin.title')}</h1>
      <p role="status" className="text-sm text-violet-900">{status ? t(status) : !data ? t('ltiAdmin.loading') : ''}</p>
      {data && <>
        {!classId && <>
          <Panel title={t('ltiAdmin.platforms')}>
            {!data.platforms?.length && <p className="text-sm">{t('ltiAdmin.noPlatforms')}</p>}
            {data.platforms?.map((platform) => (
              <details key={platform.id} className="mb-2 rounded-lg bg-white p-3">
                <summary className="cursor-pointer break-words text-sm font-semibold">
                  {platform.issuer} · {platform.client_id} · {t(`ltiAdmin.${platform.status}`)} · {t('ltiAdmin.edit')}
                </summary>
                <BorangPlatform key={revision} platform={platform} busy={busy} mutasi={mutasi} />
              </details>
            ))}
            <details className="mt-3 rounded-lg bg-white p-3">
              <summary className="cursor-pointer text-sm font-semibold">{t('ltiAdmin.create')}</summary>
              <BorangPlatform key={revision} busy={busy} mutasi={mutasi} />
            </details>
          </Panel>
          <KonfigurasiMoodle moodle={data.moodle ?? null} />
        </>}
        <Panel title={t('ltiAdmin.courses')}>
          {!data.contexts.length && <p className="text-sm">{t('ltiAdmin.noCourses')}</p>}
          <div className="space-y-2">
            {data.contexts.map((course) => (
              <form key={course.id + ':' + revision} className="grid items-end gap-3 rounded-lg bg-white p-3 md:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => {
                event.preventDefault();
                const kelas = new FormData(event.currentTarget).get('class_id') || null;
                if (kelas !== course.class_id) {
                  void mutasi('contexts/' + course.id, 'PATCH', { class_id: kelas, previous_class_id: course.class_id });
                }
              }}>
                <div className="min-w-0 break-words text-sm">
                  <p className="font-semibold">{course.title || course.label || t('ltiAdmin.untitled')}</p>
                  {course.title && course.label && <p>{course.label}</p>}
                  <p className="text-xs text-slate-600">{course.platform}</p>
                </div>
                <Medan label={t('ltiAdmin.class')}><select className={input} name="class_id" defaultValue={course.class_id ?? ''}>
                  <option value="">{t('ltiAdmin.unlinked')}</option>
                  {data.classes.map((kelas) => <option key={kelas.id} value={kelas.id}>{kelas.name}</option>)}
                </select></Medan>
                <button className={utama} disabled={busy}>{t('ltiAdmin.save')}</button>
              </form>
            ))}
          </div>
        </Panel>
        <Panel title={t('ltiAdmin.validity')}>
          <p className="mb-3 text-sm">{t(classId ? 'ltiAdmin.scopedHint' : 'ltiAdmin.globalHint')}</p>
          {!data.topics.length && <p className="mb-3 text-sm">{t('ltiAdmin.noTopics')}</p>}
          <div className="space-y-2">
            {data.topics.map((topic) => <BorangTopik key={topic.topic_code + ':' + revision} topic={topic} classId={classId} busy={busy} mutasi={mutasi} />)}
            {!classId && <BorangTopik key={revision} busy={busy} mutasi={mutasi} />}
          </div>
        </Panel>
      </>}
    </div>
  );
}
