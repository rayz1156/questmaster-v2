'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import { listClassMembers } from '@/lib/data';
import { parsePortfolioReview, portfolioLimits } from '@/lib/portfolio';
import type { PortfolioSubmission, PortfolioSubmissionWithName } from '@/lib/types';
import {
  ambilPortfolio, butangPortfolio, inputPortfolio, kadPortfolio, KandunganPortfolio,
  laluanPortfolio, MuatTurunPortfolio, StatusPortfolio, type SkopPortfolio,
} from './PaparanPortfolio';

type Peserta = { id: string; nama: string | null; hantaran?: PortfolioSubmission };
type AhliKelas = { user_id: string; qm_profiles: { display_name?: string | null } | null };
type RekodVersi = Pick<PortfolioSubmission, 'versi' | 'status' | 'teks' | 'link_url' | 'score' | 'feedback'> & {
  id: number;
  pada: string;
};

export default function PanelNilaiPortfolio(props: SkopPortfolio) {
  const { t } = useBahasa();
  const laluan = laluanPortfolio(props);
  const [peserta, setPeserta] = useState<Peserta[] | null>(null);
  const [dipilih, setDipilih] = useState('');
  const [gagal, setGagal] = useState(false);
  const [cubaan, setCubaan] = useState(0);
  const terpilih = peserta?.find(p => p.id === dipilih);
  const hantaran = terpilih?.hantaran;

  function muatSemula() {
    setGagal(false);
    setPeserta(null);
    setCubaan(cubaan + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    async function muat() {
      const response = await ambilPortfolio(laluan, { signal: controller.signal });
      if (!response.ok) throw new Error();
      const { submissions }: { submissions: PortfolioSubmissionWithName[] } = await response.json();
      const ahli: AhliKelas[] = await listClassMembers(props.classId);
      const senarai = new Map<string, Peserta>(ahli.map(a => [a.user_id, { id: a.user_id, nama: a.qm_profiles?.display_name ?? null }]));
      for (const s of submissions) {
        senarai.set(s.user_id, { id: s.user_id, nama: s.display_name ?? senarai.get(s.user_id)?.nama ?? null, hantaran: s });
      }
      if (!controller.signal.aborted) setPeserta(Array.from(senarai.values()));
    }
    muat().catch(() => { if (!controller.signal.aborted) setGagal(true); });
    return () => controller.abort();
  }, [laluan, props.classId, cubaan]);

  return (
    <section className={kadPortfolio}>
      <h2 className="text-lg font-semibold text-violet-950">{t('portfolio.title')}</h2>
      {gagal ? (
        <div role="alert">
          <p className="mb-2">{t('portfolio.loadFailed')}</p>
          <button type="button" className={butangPortfolio} onClick={muatSemula}>{t('portfolio.reload')}</button>
        </div>
      ) : peserta === null ? <p>{t('common.loadingDots')}</p> : peserta.length === 0 ? <p>{t('portfolio.noParticipants')}</p> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)]">
          <ul className="space-y-2">
            {peserta.map(p => (
              <li key={p.id}>
                <button type="button" aria-pressed={p.id === dipilih} onClick={() => setDipilih(p.id)}
                  className="flex w-full flex-wrap items-center justify-between gap-2 break-all rounded-lg border border-violet-200 bg-white px-3 py-2 text-left aria-pressed:bg-violet-100">
                  <span>{p.nama || t('portfolio.unnamedParticipant')}</span>
                  <StatusPortfolio status={p.hantaran?.status} />
                </button>
              </li>
            ))}
          </ul>
          {hantaran ? (
            <Penilaian key={hantaran.id + ':' + hantaran.versi} data={hantaran} laluan={`${laluan}/${hantaran.id}`}
              muatSemula={muatSemula} onSave={baharu => {
                setPeserta(sedia => sedia?.map(p => p.id === baharu.user_id ? { ...p, hantaran: baharu } : p) ?? null);
              }} />
          ) : <p>{t(terpilih ? 'portfolio.notSubmitted' : 'portfolio.noSelection')}</p>}
        </div>
      )}
    </section>
  );
}

function Penilaian({ data, laluan, onSave, muatSemula }: {
  data: PortfolioSubmission;
  laluan: string;
  onSave: (baharu: PortfolioSubmission) => void;
  muatSemula: () => void;
}) {
  const { t } = useBahasa();
  const [markah, setMarkah] = useState(data.score?.toString() ?? '');
  const [maklumBalas, setMaklumBalas] = useState(data.feedback ?? '');
  const [sibuk, setSibuk] = useState(false);
  const [ralat, setRalat] = useState<'changed' | 'saveFailed' | null>(null);
  const [semakan, setSemakan] = useState(0);
  const nilai = /^\d{1,3}$/.test(markah) ? Number(markah) : null;
  const grade = parsePortfolioReview({ action: 'grade', score: nilai, versi: data.versi });
  const revise = parsePortfolioReview({ action: 'revise', feedback: maklumBalas, versi: data.versi });

  async function simpan(input: ReturnType<typeof parsePortfolioReview>) {
    if (!input || sibuk || ralat === 'changed') return;
    setSibuk(true);
    setRalat(null);
    try {
      const response = await ambilPortfolio(laluan, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
      });
      if (response.status === 409) { setRalat('changed'); return; }
      if (!response.ok) throw new Error();
      const { submission }: { submission: PortfolioSubmission } = await response.json();
      onSave(submission);
      setMarkah(submission.score?.toString() ?? '');
      setMaklumBalas(submission.feedback ?? '');
      setSemakan(n => n + 1);
    } catch {
      setRalat('saveFailed');
    } finally {
      setSibuk(false);
    }
  }

  function simpanMarkah(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void simpan(grade);
  }

  return (
    <div className="min-w-0 space-y-4 rounded-xl bg-white p-4">
      <p className="font-medium">{t('portfolio.version', { version: data.versi })}</p>
      <KandunganPortfolio data={data} />
      {data.file_code && <MuatTurunPortfolio laluan={laluan} />}
      {ralat && (
        <div role="alert">
          <p className="text-sm text-red-700">{t(`portfolio.${ralat}`)}</p>
          {ralat === 'changed' && <button type="button" onClick={muatSemula} className={butangPortfolio}>{t('portfolio.reload')}</button>}
        </div>
      )}
      <form onSubmit={simpanMarkah} className="space-y-2">
        <fieldset disabled={sibuk || ralat === 'changed'} className="space-y-3">
          <label className="block text-sm">
            {t('portfolio.mark')}
            <input className={inputPortfolio} inputMode="numeric" type="number" min={0} max={100} step={1}
              value={markah} onChange={e => setMarkah(e.target.value)} />
          </label>
          <button className={butangPortfolio} type="submit" disabled={!grade}>{t('portfolio.saveGrade')}</button>
          <label className="block text-sm">
            {t('portfolio.feedback')}
            <textarea className={inputPortfolio} value={maklumBalas} maxLength={portfolioLimits.feedback} rows={4}
              onChange={e => setMaklumBalas(e.target.value)} />
          </label>
          <button className={butangPortfolio} type="button" disabled={!revise} onClick={() => simpan(revise)}>
            {t('portfolio.requestRevision')}
          </button>
        </fieldset>
        {sibuk && <p role="status">{t('portfolio.saving')}</p>}
      </form>
      <Sejarah key={semakan} laluan={laluan} />
    </div>
  );
}

function Sejarah({ laluan }: { laluan: string }) {
  const { t, bahasa } = useBahasa();
  const [rekod, setRekod] = useState<RekodVersi[]>([]);
  const [adaLagi, setAdaLagi] = useState(false);
  const [gagal, setGagal] = useState(false);
  const [sibuk, setSibuk] = useState(true);
  const [sebelum, setSebelum] = useState<number | null>(null);
  const [cubaan, setCubaan] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const url = sebelum === null ? laluan : `${laluan}?before=${sebelum}`;
    ambilPortfolio(url, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const hasil: { history: RekodVersi[]; hasMore: boolean } = await response.json();
      if (controller.signal.aborted) return;
      setRekod(sedia => [...sedia, ...hasil.history]);
      setAdaLagi(hasil.hasMore);
      setSibuk(false);
    }).catch(() => {
      if (controller.signal.aborted) return;
      setGagal(true);
      setSibuk(false);
    });
    return () => controller.abort();
  }, [laluan, sebelum, cubaan]);

  return (
    <section className="space-y-2 border-t border-violet-200 pt-3">
      <h3 className="font-semibold">{t('portfolio.history')}</h3>
      <ol className="space-y-2">
        {rekod.map(item => (
          <li key={item.id} className="space-y-2 rounded-lg border border-violet-200 p-3">
            <p className="font-medium">{t('portfolio.version', { version: item.versi })}</p>
            <time dateTime={item.pada} className="block text-sm text-ink-muted">
              {new Date(item.pada).toLocaleString(bahasa === 'ms' ? 'ms-MY' : 'en-GB')}
            </time>
            <StatusPortfolio status={item.status} />
            <KandunganPortfolio data={item} />
          </li>
        ))}
      </ol>
      {sibuk ? <p>{t('common.loadingDots')}</p> : gagal ? (
        <div role="alert">
          <p>{t('portfolio.loadFailed')}</p>
          <button className={butangPortfolio} type="button" onClick={() => { setGagal(false); setSibuk(true); setCubaan(n => n + 1); }}>
            {t('portfolio.reload')}
          </button>
        </div>
      ) : adaLagi && (
        <button className={butangPortfolio} type="button" onClick={() => { setSibuk(true); setSebelum(rekod[rekod.length - 1].id); }}>
          {t('portfolio.loadMore')}
        </button>
      )}
    </section>
  );
}
