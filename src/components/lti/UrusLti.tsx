'use client';

import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import type { KunciKamus } from '@/lib/i18n';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import TetapanLti from './TetapanLti';

export type JenisUrus = 'pautan' | 'padanan' | 'skor';

type Baris = {
  id: string; platform?: string; nama?: string | null; emel: string | null; akaun: string | null; kursus?: string | null;
  cara?: string; launch_terakhir?: string; padanan_id?: string | null; bolehUrus?: boolean;
  ada_calon?: boolean; bolehLulus?: boolean; bolehTolak?: boolean; dicipta_pada?: string;
  jenis?: 'kerja' | 'tertunda'; topik?: string; markah?: number | null; kemajuan?: string; cubaan?: number;
  ralat?: string | null; dikemas_pada?: string; log?: { status_http: number | null; ralat: string | null } | null;
};
type Senarai = { pentadbir: boolean; baris: Baris[] };

const butang = 'rounded-lg border border-violet-200 bg-white px-3 py-2 text-sm font-semibold text-violet-800 disabled:opacity-50';
const utama = 'rounded-lg bg-gradient-to-r from-violet-600 to-indigo-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';
const bahaya = 'rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-50';

const ralatKod: Record<string, KunciKamus> = {
  auth: 'ltiAdmin.auth', forbidden: 'ltiAdmin.forbidden', missing: 'ltiUrus.missing',
  sudah_diputus: 'ltiUrus.decided', tiada_calon: 'ltiUrus.noCandidate', akaun_disekat: 'ltiUrus.blocked',
  bukan_gagal: 'ltiUrus.notFailed', luput: 'ltiUrus.expired', conflict: 'ltiUrus.conflict',
};
const kunciTab: Record<JenisUrus, KunciKamus> = {
  pautan: 'ltiUrus.tabLinks', padanan: 'ltiUrus.tabMatches', skor: 'ltiUrus.tabScores',
};
const caraKunci: Record<string, KunciKamus> = {
  pautan: 'ltiUrus.byLink', emel: 'ltiUrus.byEmail', cipta: 'ltiUrus.byNew',
  sintetik: 'ltiUrus.byNew', lulus_manual: 'ltiUrus.byApproval',
};

async function api<T>(laluan: string, method = 'GET', body?: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('auth');
  const respons = await fetch('/api/lti/urus/' + laluan, {
    method, cache: 'no-store',
    headers: { Authorization: 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const hasil = await respons.json().catch(() => ({}));
  if (!respons.ok) throw new Error(hasil.code ?? 'failure');
  return hasil;
}

export function SenaraiUrus({ jenis, classId }: { jenis: JenisUrus; classId?: string }) {
  const { t, bahasa } = useBahasa();
  const confirm = useConfirm();
  const [data, setData] = useState<Senarai | null>(null);
  const [cari, setCari] = useState('');
  const [ditapis, setDitapis] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<KunciKamus | null>(null);

  const masa = (nilai?: string) => (nilai ? new Date(nilai).toLocaleString(bahasa === 'ms' ? 'ms-MY' : 'en-GB') : '');
  const gagal = useCallback((err: unknown) => {
    setStatus((err instanceof Error && ralatKod[err.message]) || 'ltiAdmin.failure');
  }, []);

  const baca = useCallback(() => {
    const query = new URLSearchParams();
    if (classId) query.set('class_id', classId);
    if (ditapis) query.set('cari', ditapis);
    return api<Senarai>(`${jenis}?${query}`);
  }, [jenis, classId, ditapis]);

  useEffect(() => {
    let aktif = true;
    void baca().then((hasil) => { if (aktif) setData(hasil); }, (err) => { if (aktif) gagal(err); });
    return () => { aktif = false; };
  }, [baca, gagal]);

  async function tindakan(laluan: string, method: string, body: unknown, berjaya: KunciKamus = 'ltiUrus.done') {
    setBusy(true);
    setStatus(null);
    try {
      await api(laluan, method, body);
      setStatus(berjaya);
    } catch (err) {
      gagal(err);
    }
    try { setData(await baca()); } catch (err) { gagal(err); }
    setBusy(false);
  }

  async function sahkan(tajuk: KunciKamus, huraian: KunciKamus) {
    return confirm({ title: t(tajuk), description: t(huraian), tone: 'danger' });
  }

  async function padamData(id: string) {
    setStatus(null);
    let akaunKosong: boolean;
    try {
      ({ akaunKosong } = await api<{ akaunKosong: boolean }>(`pautan/${id}/padam-data`, 'POST', { semak: true }));
    } catch (err) {
      gagal(err);
      return;
    }
    if (!await sahkan('ltiUrus.erase', 'ltiUrus.eraseHint')) return;
    const padam_akaun = akaunKosong && await confirm({
      title: t('ltiUrus.eraseAccount'), description: t('ltiUrus.eraseAccountHint'), tone: 'danger',
      confirmLabel: t('ltiUrus.eraseAccountYes'), cancelLabel: t('ltiUrus.keepAccount'),
    });
    setBusy(true);
    try {
      const hasil = await api<{ akaunDipadam: boolean }>(`pautan/${id}/padam-data`, 'POST', { padam_akaun });
      setStatus(padam_akaun && !hasil.akaunDipadam ? 'ltiUrus.accountKept' : 'ltiUrus.done');
    } catch (err) {
      gagal(err);
    }
    try { setData(await baca()); } catch (err) { gagal(err); }
    setBusy(false);
  }

  return (
    <div className="space-y-3">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setStatus(null); setDitapis(cari.trim()); }}>
        <input className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950"
          value={cari} maxLength={100} onChange={(e) => setCari(e.target.value)}
          aria-label={t('ltiUrus.search')} placeholder={t('ltiUrus.search')} />
        <button className={butang}>{t('ltiUrus.searchButton')}</button>
      </form>
      <p role="status" className="text-sm text-violet-900">{status ? t(status) : !data ? t('ltiAdmin.loading') : ''}</p>
      {data && !data.baris.length && <p className="text-sm">{t('ltiUrus.empty')}</p>}
      <ul className="space-y-2">
        {data?.baris.map((b) => (
          <li key={b.id} className="space-y-2 rounded-lg border border-violet-200 bg-white p-3 text-sm text-slate-900">
            <div className="min-w-0 break-words">
              <p className="font-semibold">{b.nama || b.akaun || t('ltiUrus.noName')}</p>
              {b.emel && <p>{b.emel}</p>}
              {b.akaun && b.nama && <p>{t('ltiUrus.account', { nama: b.akaun })}</p>}
              {jenis === 'pautan' && <p className="text-xs text-slate-600">
                {b.platform} · {t(caraKunci[b.cara ?? ''] ?? 'ltiUrus.byLink')} · {t('ltiUrus.lastLaunch', { masa: masa(b.launch_terakhir) })}
              </p>}
              {jenis === 'padanan' && <p className="text-xs text-slate-600">
                {[b.platform, b.kursus, masa(b.dicipta_pada)].filter(Boolean).join(' · ')}
              </p>}
              {jenis === 'skor' && <>
                <p>
                  {b.topik} · {b.kemajuan === 'PendingManual' ? t('ltiUrus.pendingGrade')
                    : b.markah == null ? t('ltiUrus.fullGrade') : `${b.markah}/100`}
                </p>
                <p className="text-xs text-slate-600">
                  {[b.kursus, t(b.jenis === 'tertunda' ? 'ltiUrus.notQueued' : 'ltiUrus.sendFailed'),
                    t('ltiUrus.attempts', { bil: b.cubaan ?? 0 }), masa(b.dikemas_pada)].filter(Boolean).join(' · ')}
                </p>
                {(b.ralat || b.log) && <p className="text-xs text-red-700">
                  {[b.log?.status_http ? `HTTP ${b.log.status_http}` : null, b.ralat || b.log?.ralat].filter(Boolean).join(' · ')}
                </p>}
              </>}
            </div>
            <div className="flex flex-wrap gap-2">
              {jenis === 'padanan' && <>
                {b.bolehLulus && b.ada_calon && <button type="button" className={utama} disabled={busy}
                  onClick={() => void tindakan(`padanan/${b.id}`, 'POST', { keputusan: 'lulus' })}>{t('ltiUrus.approve')}</button>}
                {b.bolehTolak && <button type="button" className={bahaya} disabled={busy} onClick={async () => {
                  if (await sahkan('ltiUrus.reject', 'ltiUrus.rejectHint')) {
                    await tindakan(`padanan/${b.id}`, 'POST', { keputusan: 'tolak' });
                  }
                }}>{t('ltiUrus.reject')}</button>}
                {!b.bolehTolak && <p className="text-xs text-slate-600">{t('ltiUrus.adminOnly')}</p>}
                {b.bolehTolak && !b.bolehLulus && b.ada_calon
                  && <p className="text-xs text-slate-600">{t('ltiUrus.approveAdminOnly')}</p>}
              </>}
              {jenis === 'pautan' && <>
                {b.bolehUrus && <button type="button" className={bahaya} disabled={busy} onClick={async () => {
                  if (await sahkan('ltiUrus.unlink', 'ltiUrus.unlinkHint')) await tindakan(`pautan/${b.id}`, 'DELETE', undefined);
                }}>{t('ltiUrus.unlink')}</button>}
                {b.bolehUrus && b.padanan_id && <button type="button" className={bahaya} disabled={busy} onClick={async () => {
                  if (await sahkan('ltiUrus.rejectMatch', 'ltiUrus.rejectHint')) {
                    await tindakan(`padanan/${b.padanan_id}`, 'POST', { keputusan: 'tolak' });
                  }
                }}>{t('ltiUrus.rejectMatch')}</button>}
                {data.pentadbir && <button type="button" className={bahaya} disabled={busy}
                  onClick={() => void padamData(b.id)}>{t('ltiUrus.erase')}</button>}
                {!b.bolehUrus && <p className="text-xs text-slate-600">{t('ltiUrus.adminOnly')}</p>}
              </>}
              {jenis === 'skor' && <button type="button" className={utama} disabled={busy}
                onClick={() => void tindakan(`skor/${b.id}`, 'POST', {}, 'ltiUrus.queued')}>{t('ltiUrus.resend')}</button>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TabUrus<T extends string>({ tab, pilih, senarai }: {
  tab: T; pilih: (nilai: T) => void; senarai: { id: T; label: KunciKamus }[];
}) {
  const { t } = useBahasa();
  return (
    <div role="tablist" className="flex flex-wrap gap-2">
      {senarai.map((s) => (
        <button key={s.id} type="button" role="tab" aria-selected={tab === s.id}
          className={tab === s.id ? utama : butang} onClick={() => pilih(s.id)}>{t(s.label)}</button>
      ))}
    </div>
  );
}

export const TAB_URUS: { id: JenisUrus; label: KunciKamus }[] = (['pautan', 'padanan', 'skor'] as const)
  .map((id) => ({ id, label: kunciTab[id] }));

export default function AdminLti() {
  const [tab, setTab] = useState<'tetapan' | JenisUrus>('tetapan');
  return (
    <>
      <div className="mx-auto max-w-6xl px-4 pt-6">
        <TabUrus tab={tab} pilih={setTab} senarai={[{ id: 'tetapan', label: 'ltiUrus.tabSettings' }, ...TAB_URUS]} />
      </div>
      {tab === 'tetapan' ? <TetapanLti /> : (
        <div className="mx-auto max-w-6xl px-4 py-6"><SenaraiUrus key={tab} jenis={tab} /></div>
      )}
    </>
  );
}
