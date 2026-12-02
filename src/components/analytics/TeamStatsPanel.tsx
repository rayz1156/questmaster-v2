'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { Users } from 'lucide-react';
import { useBahasa } from '@/lib/i18n/BahasaProvider';

type Member = { userId: string; name: string; approvedSubmissions: number };
type Team = {
  id: string;
  name: string;
  score: number;
  maxMembers: number;
  memberCount: number;
  awardedPoints: number;
  totalApprovedContributions: number;
  topContributorShare: number;
  balanceScore: number;
  members: Member[];
};
type HuntBlock = { huntId: string; huntTitle: string; teams: Team[] };
type Resp = { hunts: HuntBlock[] };

function balanceColor(score: number): string {
  if (score >= 75) return 'bg-emerald-500';
  if (score >= 50) return 'bg-amber-500';
  return 'bg-rose-500';
}

export default function TeamStatsPanel({ classId }: { classId: string | null }) {
  const { t } = useBahasa();
  const [data, setData] = useState<Resp | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!classId || classId === 'all') { setData(null); return; }
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const headers: Record<string, string> = {};
        if (session?.access_token) headers['Authorization'] = `Bearer ${session.access_token}`;
        const r = await fetch(`/api/analytics/team-stats?classId=${encodeURIComponent(classId)}`, { headers });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? t('analytics.loadFailed'));
        if (!cancelled) setData(j as Resp);
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : t('analytics.failed'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [classId, t]);

  if (!classId || classId === 'all') {
    return (
      <div className="bg-white rounded-[14px] border border-[#e5e9f2] shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-5">
        <h2 className="text-[15px] font-bold text-[#1f2b3a] flex items-center gap-2"><Users className="w-5 h-5 text-[#854fff]"/> {t('analytics.team.title')}</h2>
        <p className="text-xs text-ink-faint mt-2">{t('analytics.team.pickHint')}</p>
      </div>
    );
  }

  const hunts = data?.hunts ?? [];
  const allTeams = hunts.flatMap(h => h.teams);
  const avgBalance = allTeams.length > 0
    ? Math.round(allTeams.reduce((s, pas) => s + pas.balanceScore, 0) / allTeams.length * 10) / 10
    : 0;
  const skewedCount = allTeams.filter(pas => pas.balanceScore < 50 && pas.totalApprovedContributions > 0).length;

  // Label keseimbangan mengikut bahasa pengguna.
  const balanceLabel = (score: number): string =>
    score >= 75 ? t('analytics.team.balanced') : score >= 50 ? t('analytics.team.mixed') : t('analytics.team.skewed');

  return (
    <div className="bg-white rounded-[14px] border border-[#e5e9f2] shadow-[0_1px_2px_rgba(16,24,40,0.04)] p-5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="text-[15px] font-bold text-[#1f2b3a] flex items-center gap-2">
          <Users className="w-5 h-5 text-[#854fff]"/> {t('analytics.team.title')} <span className="ml-2 inline-flex items-center justify-center w-6 h-6 rounded-[10px] bg-[#f2ecff] text-[#5a2bd6] text-xs font-semibold align-middle" aria-label={t('analytics.levelBadge', { n: 3 })}>3</span>
        </h2>
        <div className="text-xs text-ink-faint">
          {t('analytics.team.summary', { n: allTeams.length, purata: avgBalance, senget: skewedCount })}
        </div>
      </div>
      <p className="text-xs text-ink-faint mt-1">{t('analytics.team.balanceNote')}</p>

      {loading && <div className="mt-4 text-sm text-ink-faint">{t('common.loadingDots')}</div>}
      {error && <div className="mt-4 text-sm text-red-600">{error}</div>}
      {!loading && hunts.length === 0 && !error && (
        <div className="mt-4 text-sm text-ink-faint">{t('analytics.team.noTeams')}</div>
      )}

      <div className="mt-4 space-y-5">
        {hunts.map(h => h.teams.length > 0 && (
          <div key={h.huntId}>
            <h3 className="text-sm font-semibold text-[#1f2b3a] mb-2">{h.huntTitle}</h3>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {h.teams.map(pas => {
                const isOpen = expanded[pas.id] ?? false;
                return (
                  <div key={pas.id} className="rounded-[10px] border border-[#e5e9f2] bg-[#f5f6fa] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-[#1f2b3a] truncate">{pas.name}</div>
                        <div className="text-xs text-ink-faint">{t('analytics.team.membersPtsSubs', { penuh: pas.memberCount, maks: pas.maxMembers, mata: pas.score, siap: pas.totalApprovedContributions })}</div>
                      </div>
                      <span className={`text-xs px-2 py-0.5 rounded-full text-white ${balanceColor(pas.balanceScore)}`}>
                        {balanceLabel(pas.balanceScore)} {pas.balanceScore}%
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-[#e5e9f2] overflow-hidden">
                        <div className={`h-full ${balanceColor(pas.balanceScore)}`} style={{ width: `${Math.min(100, pas.balanceScore)}%` }} />
                      </div>
                      <span className="text-[10px] text-ink-faint tabular-nums">{t('analytics.team.topShare', { n: pas.topContributorShare })}</span>
                    </div>
                    <button
                      onClick={() => setExpanded(s => ({ ...s, [pas.id]: !isOpen }))}
                      className="mt-2 text-xs text-[#854fff] hover:underline"
                    >
                      {isOpen ? t('analytics.team.hideMembers') : t('analytics.team.showMembers', { n: pas.memberCount })}
                    </button>
                    {isOpen && (
                      <ul className="mt-2 space-y-1">
                        {pas.members.map(m => {
                          const share = pas.totalApprovedContributions > 0 ? (m.approvedSubmissions / pas.totalApprovedContributions) * 100 : 0;
                          return (
                            <li key={m.userId} className="flex items-center gap-2 text-xs">
                              <span className="flex-1 truncate text-[#526484]">{m.name}</span>
                              <div className="w-24 h-1.5 rounded-full bg-[#e5e9f2] overflow-hidden">
                                <div className="h-full bg-purple-500" style={{ width: `${share}%` }} />
                              </div>
                              <span className="tabular-nums text-ink-faint w-12 text-right">{t('analytics.team.subCount', { n: m.approvedSubmissions })}</span>
                            </li>
                          );
                        })}
                        {pas.members.length === 0 && <li className="text-xs text-ink-faint">{t('analytics.team.noMembers')}</li>}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
