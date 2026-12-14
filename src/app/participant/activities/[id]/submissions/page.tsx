'use client';
/**
 * Papan penghantaran aktiviti (peserta), pembungkus rupa v3 KZ-023:
 * PageHead + Card di sekeliling SubmissionBoardView sedia ada.
 * Komponen papan tidak ditulis semula.
 */
import ParticipantShell from "@/components/ParticipantShell";

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import BorangPortfolio from '@/components/portfolio/BorangPortfolio';
import SubmissionBoardView from '@/components/submission-board/SubmissionBoardView';
import { supabase } from '@/lib/supabase';
import type { SubmissionBoard, SubmissionBoardColumn, SubmissionBoardItem } from '@/lib/submission-boards';
import { Alert, Card, PageHead } from '@/components/ui';
import { useBahasa } from '@/lib/i18n/BahasaProvider';


/** Wrap fetch() to attach the Supabase access token. */
async function authedFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  const headers = new Headers(init.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}


export default function ParticipantSubmissionsPage() {
  const { id } = useParams<{ id: string }>();
  return <HalamanPenghantaran key={id} huntId={id} />;
}

function HalamanPenghantaran({ huntId }: { huntId: string }) {
  const { t } = useBahasa();
  const [portfolio, setPortfolio] = useState(false);
  const [classId, setClassId] = useState<string | null>(null);
  const [data, setData] = useState<{ board: SubmissionBoard | null; items: SubmissionBoardItem[]; columns: SubmissionBoardColumn[]; myRole: 'educator' | 'student' | 'admin'; myId: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        // Find the class this hunt belongs to (hunts.class_id), then load the board.
        const { data: hunt } = await supabase.from('qm_hunts').select('class_id,portfolio_individu').eq('id', huntId).maybeSingle();
        if (!hunt) throw new Error(t('papanKelas.activityNotFound'));
        setClassId(hunt.class_id);
        if (hunt.portfolio_individu) {
          setPortfolio(true);
          return;
        }
        const r = await authedFetch(`/api/submission-boards/${huntId}/${hunt.class_id}`, { cache: 'no-store' });
        if (!r.ok) throw new Error((await r.json()).error || t('papanKelas.failedToLoad'));
        const j = await r.json();
        setData({ board: j.board, items: j.items || [], columns: j.columns || [], myRole: j.myRole || 'student', myId: j.myId });
      } catch (e) { setErr((e as { message?: string })?.message || String(e)); }
    })();
  }, [huntId, t]);

  return (
    <ParticipantShell>
      <PageHead
        title={t("papanKelas.mySubmissions")}
        secondaryActions={[
          { label: t('common.back'), icon: <ArrowLeft className="w-4 h-4" />, href: '/participant/home' },
        ]}
      />
      {err && <Alert tone="danger" className="mb-4">{err}</Alert>}
      {!portfolio && !data && !err && <p className="text-[14px] text-ink-muted">{t("common.loadingDots")}</p>}
      {portfolio && classId && <BorangPortfolio huntId={huntId} classId={classId} />}
      {data && classId && (
        <Card padat>
          <SubmissionBoardView
            huntId={huntId}
            classId={classId}
            initialBoard={data.board}
            initialItems={data.items}
            initialColumns={data.columns}
            myRole={data.myRole}
            myId={data.myId}
          />
        </Card>
      )}
    </ParticipantShell>
  );
}