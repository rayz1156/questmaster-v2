'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import { parsePortfolioSubmission, portfolioLimits } from '@/lib/portfolio';
import type { PortfolioSubmission } from '@/lib/types';
import {
  ambilPortfolio, butangPortfolio, inputPortfolio, kadPortfolio, KandunganPortfolio,
  laluanPortfolio, MuatTurunPortfolio, StatusPortfolio, type SkopPortfolio,
} from './PaparanPortfolio';

type DataPortfolio = { submission: PortfolioSubmission | null; can_submit: boolean };

export default function BorangPortfolio(props: SkopPortfolio) {
  const { t } = useBahasa();
  const laluan = laluanPortfolio(props);
  const [data, setData] = useState<DataPortfolio | null>(null);
  const [gagal, setGagal] = useState(false);
  const [cubaan, setCubaan] = useState(0);
  // Hantaran yang sudah diterima tidak membuka borang secara automatik, supaya
  // butang "Hantar versi baharu" tidak disangka permintaan pembetulan.
  const [ubah, setUbah] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    ambilPortfolio(laluan, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const hasil: DataPortfolio = await response.json();
      if (!controller.signal.aborted) setData(hasil);
    }).catch(() => {
      if (!controller.signal.aborted) setGagal(true);
    });
    return () => controller.abort();
  }, [laluan, cubaan]);

  return (
    <section className={kadPortfolio}>
      <h2 className="text-lg font-semibold text-violet-950">{t('portfolio.title')}</h2>
      {gagal ? (
        <div role="alert">
          <p className="mb-2">{t('portfolio.loadFailed')}</p>
          <button type="button" className={butangPortfolio} onClick={() => { setGagal(false); setCubaan(cubaan + 1); }}>{t('portfolio.reload')}</button>
        </div>
      ) : !data ? <p>{t('common.loadingDots')}</p> : (
        <>
          <StatusPortfolio status={data.submission?.status} />
          {data.submission && (
            <>
              <KandunganPortfolio data={data.submission} />
              {data.submission.file_code && <MuatTurunPortfolio key={data.submission.versi} laluan={`${laluan}/${data.submission.id}`} />}
            </>
          )}
          {data.submission?.status === 'in_review' && (
            <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              {t('portfolio.received', { version: data.submission.versi })}
            </p>
          )}
          {!data.can_submit ? <p role="status">{t('portfolio.submissionsClosed')}</p>
            : data.submission && data.submission.status !== 'needs_revision' && !ubah ? (
              <button type="button" className={butangPortfolio} onClick={() => setUbah(true)}>{t('portfolio.editSubmission')}</button>
            ) : (
              <>
                <Hantaran key={data.submission?.versi ?? 0} classId={props.classId} huntId={props.huntId}
                  submission={data.submission}
                  onSaved={submission => { setData({ ...data, submission }); setUbah(false); }}
                  onClosed={() => setData({ ...data, can_submit: false })} />
                {ubah && <button type="button" className="text-sm text-violet-700 underline" onClick={() => setUbah(false)}>{t('portfolio.cancelEdit')}</button>}
              </>
            )}
        </>
      )}
    </section>
  );
}

function Hantaran({ classId, huntId, submission, onSaved, onClosed }: SkopPortfolio & {
  submission: PortfolioSubmission | null;
  onSaved: (submission: PortfolioSubmission) => void;
  onClosed: () => void;
}) {
  const { t } = useBahasa();
  const [teks, setTeks] = useState(submission?.teks ?? '');
  const [link, setLink] = useState(submission?.link_url ?? '');
  const [fail, setFail] = useState<File | null>(null);
  const [fileCode, setFileCode] = useState<string | null>(submission?.file_code ?? null);
  const [sibuk, setSibuk] = useState(false);
  const [ralat, setRalat] = useState<'invalidSubmission' | 'saveFailed' | 'uploadFailed' | null>(null);

  async function hantar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRalat(null);
    const input = parsePortfolioSubmission({ teks, linkUrl: link, fileCode: fileCode ?? (fail ? 's5__fail_baharu' : null) });
    if (!input) { setRalat('invalidSubmission'); return; }

    setSibuk(true);
    try {
      let kod = fileCode;
      if (fail && !kod) {
        const badan = new FormData();
        badan.set('file', fail);
        try {
          const url = `/api/learning-boards/${encodeURIComponent(classId)}/upload-file?portfolioHuntId=${encodeURIComponent(huntId)}`;
          const upload = await ambilPortfolio(url, { method: 'POST', body: badan });
          if (!upload.ok) throw new Error();
          const hasil: { fileCode: string } = await upload.json();
          kod = hasil.fileCode;
          setFileCode(kod);
        } catch {
          setRalat('uploadFailed');
          return;
        }
      }
      const response = await ambilPortfolio(laluanPortfolio({ classId, huntId }), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...input, fileCode: kod }),
      });
      if (response.status === 423) { onClosed(); return; }
      if (!response.ok) throw new Error();
      const hasil: { submission: PortfolioSubmission } = await response.json();
      onSaved(hasil.submission);
    } catch {
      setRalat('saveFailed');
    } finally {
      setSibuk(false);
    }
  }

  return (
    <form onSubmit={hantar}>
      <fieldset disabled={sibuk} className="space-y-3">
        <label className="block text-sm">
          {t('portfolio.text')}
          <textarea className={inputPortfolio} value={teks} rows={4} maxLength={portfolioLimits.teks} onChange={e => setTeks(e.target.value)} />
        </label>
        <label className="block text-sm">
          {t('portfolio.link')}
          <input className={inputPortfolio} type="url" value={link} maxLength={portfolioLimits.linkUrl} onChange={e => setLink(e.target.value)} />
        </label>
        {submission?.file_code && !fail && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={fileCode === submission.file_code} onChange={e => setFileCode(e.target.checked ? submission.file_code : null)} />
            {t('portfolio.keepFile')}
          </label>
        )}
        <label className="block text-sm">
          {t('portfolio.file')}
          <input className={inputPortfolio} type="file" onChange={e => { setFail(e.target.files?.[0] ?? null); setFileCode(null); }} />
        </label>
        {ralat && <p role="alert" className="text-sm text-red-700">{t(`portfolio.${ralat}`)}</p>}
        <button type="submit" className={butangPortfolio}>
          {t(sibuk ? 'portfolio.saving' : submission ? 'portfolio.resubmit' : 'portfolio.submit')}
        </button>
      </fieldset>
    </form>
  );
}
