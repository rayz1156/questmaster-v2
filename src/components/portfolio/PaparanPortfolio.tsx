'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import { portfolioHttpsUrl } from '@/lib/portfolio';
import type { PortfolioStatus, PortfolioSubmission } from '@/lib/types';

export type SkopPortfolio = { huntId: string; classId: string };

export function laluanPortfolio({ huntId, classId }: SkopPortfolio) {
  return `/api/portfolio/${encodeURIComponent(huntId)}/${encodeURIComponent(classId)}`;
}

export async function ambilPortfolio(url: string, init: RequestInit = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Unauthorized');
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${session.access_token}`);
  return fetch(url, { ...init, headers, cache: 'no-store', redirect: 'error' });
}

export const butangPortfolio = 'rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
export const inputPortfolio = 'w-full rounded-lg border border-violet-200 bg-white p-2 text-ink';
export const kadPortfolio = 'space-y-4 rounded-xl border border-violet-200 bg-violet-50 p-4';

const kunciStatus = {
  in_review: 'portfolio.inReview',
  needs_revision: 'portfolio.needsRevision',
  graded: 'portfolio.graded',
} as const;

export function StatusPortfolio({ status }: { status?: PortfolioStatus }) {
  const { t } = useBahasa();
  return (
    <span className="inline-block rounded-full bg-violet-100 px-2 py-1 text-sm font-medium text-violet-900">
      {t(status ? kunciStatus[status] : 'portfolio.notSubmitted')}
    </span>
  );
}

type Kandungan = Pick<PortfolioSubmission, 'teks' | 'link_url' | 'score' | 'feedback'>;
export function KandunganPortfolio({ data }: { data: Kandungan }) {
  const { t } = useBahasa();
  const url = portfolioHttpsUrl(data.link_url);
  return (
    <div className="space-y-2 break-words text-sm">
      {data.teks && <p className="whitespace-pre-wrap">{data.teks}</p>}
      {url && <a href={url} rel="noopener noreferrer" target="_blank" className="text-violet-800 underline">{data.link_url}</a>}
      {data.score !== null && <p><strong>{t('portfolio.mark')}</strong> {data.score}</p>}
      {data.feedback && <p className="whitespace-pre-wrap"><strong>{t('portfolio.feedback')}</strong> {data.feedback}</p>}
    </div>
  );
}

export function MuatTurunPortfolio({ laluan }: { laluan: string }) {
  const { t } = useBahasa();
  const [sibuk, setSibuk] = useState(false);
  const [gagal, setGagal] = useState(false);

  async function muatTurun() {
    setGagal(false);
    setSibuk(true);
    try {
      const response = await ambilPortfolio(`${laluan}/file`);
      if (!response.ok) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const pautan = document.createElement('a');
      const nama = /filename="([A-Za-z0-9._-]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1];
      pautan.href = url;
      pautan.download = nama ?? 'portfolio';
      pautan.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setGagal(true);
    } finally {
      setSibuk(false);
    }
  }

  return (
    <div>
      <button type="button" className={butangPortfolio} onClick={muatTurun} disabled={sibuk}>{t('portfolio.download')}</button>
      {gagal && <p role="alert" className="mt-2 text-sm text-red-700">{t('portfolio.downloadFailed')}</p>}
    </div>
  );
}
