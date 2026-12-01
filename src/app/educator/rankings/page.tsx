"use client";
/**
 * Rankings pendidik, rupa v3 KZ-022.
 *
 * Baris jadual guna DataTable kit (InitialTile, lencana, penomboran pelanggan,
 * baris kembang ahli kumpulan). Podium, fungsi kira markah, kitaran segar
 * 8 saat dan panggilan data tidak berubah. Kod mati penyesuaian markah
 * (tiada UI pemanggil sejak sebelum tiket ini) dibuang supaya fail lulus
 * lint; panggilan data penyesuaian kekal dimuat.
 */
import Shell from "@/components/Shell";
import ClassShell from "@/components/ClassShell";
import { LeaderboardPodium } from "@/components/LiveLeaderboard";
import KedudukanIndividuV4, { segmenLalai } from "@/components/educator/KedudukanIndividuV4";
import { EDU_TABS } from '@/lib/eduTabs';
import { useEffect, useState, useRef, Suspense, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { BarChart3, Users, RefreshCw, User as UserIcon } from "lucide-react";
import { listMyHuntsByClass, listTeamScores, listClassTeamScores, listScoreAdjustments, listMyClasses, listTeamMembers, listClassIndividualScores, type Hunt, type TeamScore, type ScoreAdjustment, type Klass, type ClassIndividualScore } from "@/lib/data";
import {
  Alert,
  Button,
  DataTable,
  EmptyState,
  InitialTile,
  PageHead,
  ProgressBar,
  Select,
  type DataColumn,
} from "@/components/ui";
import { useBahasa } from "@/lib/i18n/BahasaProvider";

type AggScore = { team_id: string; team_name: string; total_score: number; quest_count: number };
type BarisRank = { team_id: string; team_name: string; total_score: number; rank: number; quest_count?: number };
type AhliKumpulan = { user_id: string; profile?: { display_name?: string | null; email?: string | null } | null };

// ===== KZ-V4-9: segmen Pasukan / Individu =====

const KUNCI_SEGMEN = "kz_kedudukan_segmen";
type Segmen = "pasukan" | "individu";

/** Baca pilihan segmen tersimpan; null jika tiada atau localStorage tidak tersedia. */
function bacaSegmenTersimpan(): Segmen | null {
  try {
    const v = localStorage.getItem(KUNCI_SEGMEN);
    return v === "pasukan" || v === "individu" ? v : null;
  } catch { return null; }
}

/** Simpan pilihan segmen; kegagalan penyimpanan tidak boleh mematahkan halaman. */
function simpanSegmen(v: Segmen) {
  try { localStorage.setItem(KUNCI_SEGMEN, v); } catch { /* abaikan */ }
}

/**
 * Kepala lajur v4: 12px, huruf besar, #6e7f99. Kit DataTable menetapkan
 * 13px pada `th`; span ini mengatasinya dengan cara yang sama seperti tab
 * Orang (KZ-V4-7). Komponen tempatan, tidak dieksport (pengajaran KZ-V4-7).
 */
function KepalaV4({ children }: { children: ReactNode }) {
  return (
    <span className="text-[12px] font-semibold uppercase tracking-wide text-[#6e7f99]">
      {children}
    </span>
  );
}

function RankingsInner() {
  const { t } = useBahasa();
  const [classes, setClasses] = useState<Klass[]>([]);
  const sp = useSearchParams();
  const [classId, setClassId] = useState(sp.get('classId') || "");
  const [hunts, setHunts] = useState<Hunt[]>([]);
  const [activeId, setActiveId] = useState(""); // "" means all quests, or a specific hunt id
  const [scores, setScores] = useState<TeamScore[]>([]);
  const [aggScores, setAggScores] = useState<AggScore[]>([]);
  // Penyesuaian markah terus dimuat (panggilan data tidak berubah) walaupun
  // halaman ini belum memaparnya; tiada UI memanggilnya lagi.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const [adj, setAdj] = useState<ScoreAdjustment[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [expandedTeam, setExpandedTeam] = useState<string | null>(null);
  const [teamMembers, setTeamMembers] = useState<Record<string, AhliKumpulan[]>>({});
  const [halaman, setHalaman] = useState(1);

  // ===== KZ-V4-9: segmen Pasukan / Individu =====
  const [segmen, setSegmen] = useState<Segmen | null>(() => bacaSegmenTersimpan());
  const [barisIndividu, setBarisIndividu] = useState<ClassIndividualScore[]>([]);
  const [dataSiap, setDataSiap] = useState(false);
  const lalaiDikiraRef = useRef(false);

  const pilihSegmen = (p: Segmen) => {
    setSegmen(p);
    simpanSegmen(p);
  };

  // Muat senarai individu hanya bila segmen Individu dibuka (atau kelas bertukar).
  const muatIndividu = async () => {
    if (!classId) return;
    const r = await listClassIndividualScores(classId).catch(() => [] as ClassIndividualScore[]);
    setBarisIndividu(r);
  };

  useEffect(() => {
    if (segmen === "individu") void muatIndividu();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segmen, classId]);

  const toggleTeam = async (teamId: string) => {
    if (expandedTeam === teamId) { setExpandedTeam(null); return; }
    setExpandedTeam(teamId);
    if (!teamMembers[teamId]) {
      try {
        const members = (await listTeamMembers(teamId)) as AhliKumpulan[];
        setTeamMembers(prev => ({ ...prev, [teamId]: members }));
      } catch (e) { console.error(e); }
    }
  };

  // Load classes on mount
  useEffect(() => {
    (async () => {
      const cs = await listMyClasses();
      setClasses(cs);
      if (cs[0]) { setClassId(prev => prev || cs[0].id); }
    })();
  }, []);

  // Load hunts when class changes
  useEffect(() => {
    if (!classId) { setHunts([]); setActiveId(""); return; }
    (async () => {
      const hs = await listMyHuntsByClass(classId);
      setHunts(hs);
      setActiveId(""); // default to "All Quests"
    })();
  }, [classId]);

  // Load scores when activeId or hunts change
  useEffect(() => {
    if (!classId) return;
    loadScores();
    const pemasa = setInterval(loadScores, 8000);
    return () => clearInterval(pemasa);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, hunts, classId]);

  async function loadScores() {
    try {
      setErr(null);
      if (activeId) {
        // Individual quest
        const s = await listTeamScores(activeId);
        setScores(s);
        setAggScores([]);
        const a = await listScoreAdjustments(activeId);
        setAdj(a);
      } else {
      // Try class-level team scores first (handles class-scoped teams)
      try {
        const cts = await listClassTeamScores(classId);
        if (cts && cts.length > 0) {
          const aggCls = cts.map(r => ({ team_id: r.team_id, team_name: r.team_name, total_score: Number(r.total_score)||0, quest_count: hunts.length }))
            .sort((a,b)=>b.total_score-a.total_score);
          setScores([]);
          setAggScores(aggCls);
          setAdj([]);
          return;
        }
      } catch { /* fall through to legacy per-hunt aggregation */ }
        // All quests in class - aggregate
        const allScores: TeamScore[] = [];
        const allAdj: ScoreAdjustment[] = [];
        for (const h of hunts) {
          try {
            const s = await listTeamScores(h.id);
            allScores.push(...s);
            const a = await listScoreAdjustments(h.id);
            allAdj.push(...a);
          } catch {}
        }
        // Aggregate by team
        const map = new Map<string, AggScore>();
        for (const s of allScores) {
          const existing = map.get(s.team_id);
          if (existing) {
            existing.total_score += s.total_score;
            existing.quest_count++;
          } else {
            map.set(s.team_id, { team_id: s.team_id, team_name: s.team_name, total_score: s.total_score, quest_count: 1 });
          }
        }
        const agg = Array.from(map.values()).sort((a, b) => b.total_score - a.total_score);
        setAggScores(agg);
        setScores([]);
        setAdj(allAdj.sort((a, b) => b.created_at.localeCompare(a.created_at)));
      }
      setDataSiap(true);
    } catch (e: unknown) { setErr(e instanceof Error ? e.message : t('educator.rankings.loadFailed')); }
  }

  // Markah sama berkongsi pangkat yang sama, dan pangkat seterusnya melompat.
  const withRank = (rows: { team_id: string; team_name: string; total_score: number }[]) => {
    let lastScore: number | null = null;
    let lastRank = 0;
    return rows.map((r, i) => {
      const rank = lastScore !== null && r.total_score === lastScore ? lastRank : i + 1;
      lastScore = r.total_score; lastRank = rank;
      return { ...r, rank };
    });
  };
  const leaderboard = activeId ? scores.sort((a, b) => b.total_score - a.total_score) : aggScores;

  // Lalai segmen dikira SEKALI selepas data pasukan dimuat, hanya jika tiada
  // pilihan tersimpan (spesifikasi KZ-V4-9 item 1).
  const rankedRef = useRef<BarisRank[]>([]);
  useEffect(() => {
    if (!dataSiap || lalaiDikiraRef.current) return;
    lalaiDikiraRef.current = true;
    setSegmen((s) => (s === null ? segmenLalai(rankedRef.current) : s));
  }, [dataSiap]);

  const ranked: BarisRank[] = withRank(leaderboard as { team_id: string; team_name: string; total_score: number }[]);
  rankedRef.current = ranked;
  const top = ranked.length > 0 ? Math.max(1, ...ranked.map(r => r.total_score)) : 1;
  const semuaSifar = ranked.length > 0 && ranked.every(r => r.total_score === 0);

  const lajur: DataColumn<BarisRank>[] = [
    {
      key: "rank",
      header: <KepalaV4>{t('educator.rankings.colRank')}</KepalaV4>,
      render: (r) => (
        <span className="flex items-center gap-1.5 text-[14px] font-semibold text-ink tabular-nums">
          {semuaSifar ? "–" : r.rank}
          {r.rank === 1 && !semuaSifar && <span className="w-1.5 h-1.5 rounded-full bg-[#E3B341]" aria-hidden="true" />}
        </span>
      ),
    },
    {
      key: "team",
      header: <KepalaV4>{t('educator.rankings.colTeam')}</KepalaV4>,
      render: (r, i) => (
        <span className="flex items-center gap-3 py-3">
          <InitialTile name={r.team_name} index={i} />
          <span className="text-[15px] font-bold text-[#1f2b3a] truncate">{r.team_name}</span>
        </span>
      ),
    },
    {
      key: "activities",
      header: <KepalaV4>{t('educator.rankings.colActivities')}</KepalaV4>,
      hideOnMobile: true,
      className: "text-right",
      render: (r) => (
        <span className="text-[13px] text-ink-faint tabular-nums">
          {r.quest_count != null ? r.quest_count : hunts.length}
        </span>
      ),
    },
    {
      key: "progress",
      header: <KepalaV4>{t('educator.rankings.colProgress')}</KepalaV4>,
      hideOnMobile: true,
      render: (r) => (
        <ProgressBar value={r.total_score} max={top} label={t('educator.rankings.progressFor', { nama: r.team_name })} />
      ),
    },
    {
      key: "points",
      header: <KepalaV4>{t('educator.rankings.colPoints')}</KepalaV4>,
      className: "text-right",
      render: (r) => <span className="text-[15px] font-bold text-[#1f2b3a] tabular-nums">{r.total_score}</span>,
    },
  ];

  const board = (
    <>
      <div className="flex items-end justify-between gap-4 flex-wrap mb-5">
        <div>
          <h2 className="text-[24px] font-bold text-[#1f2b3a]">
            {semuaSifar ? t('educator.rankings.titleZero') : t('educator.rankings.title')}
          </h2>
          <p className="text-[15px] text-[#526484] mt-0.5">
            {t('educator.rankings.desc')}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {classId && segmen !== "individu" && hunts.length > 0 && (
            <Select className="w-auto" value={activeId} onChange={e => setActiveId(e.target.value)} aria-label={t('educator.rankings.filterAria')}>
              <option value="">{t('educator.rankings.allActivities')}</option>
              {hunts.map(h => <option key={h.id} value={h.id}>{h.title}</option>)}
            </Select>
          )}
          <Button variant="outline" onClick={() => (segmen === "individu" ? muatIndividu() : loadScores())}>
            <RefreshCw className="w-4 h-4" /> {t('common.refresh')}
          </Button>
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-kz-up">
            <span className="w-1.5 h-1.5 rounded-full bg-kz-up" aria-hidden="true" /> {t('educator.rankings.live')}
          </span>
        </div>
      </div>

      {/* KZ-V4-9: segmen v4 Pasukan / Individu, hanya dalam cabang classId. */}
      {classId && (
        <div className="mb-5">
          <div className="inline-flex rounded-[10px] border border-[#dbdfea] bg-white overflow-hidden text-[14px]" role="group" aria-label={t('educator.rankings.segAria')}>
            <button
              type="button"
              onClick={() => pilihSegmen("pasukan")}
              aria-pressed={segmen === "pasukan"}
              className={`px-3.5 py-1.5 font-medium transition ${segmen === "individu" ? "text-ink-muted hover:text-ink" : "bg-[#f2ecff] text-[#5a2bd6]"}`}
            >
              {t('educator.rankings.segPasukan')}
            </button>
            <button
              type="button"
              onClick={() => pilihSegmen("individu")}
              aria-pressed={segmen === "individu"}
              className={`px-3.5 py-1.5 font-medium transition border-l border-[#dbdfea] ${segmen === "individu" ? "bg-[#f2ecff] text-[#5a2bd6]" : "text-ink-muted hover:text-ink"}`}
            >
              {t('educator.rankings.segIndividu')}
            </button>
          </div>
        </div>
      )}

      {err && <div className="text-sm text-kz-down mb-3">{err}</div>}

      {segmen === "individu" ? (
        <KedudukanIndividuV4 baris={barisIndividu} />
      ) : (
        <>
          {semuaSifar && (
            <Alert tone="info" icon={<BarChart3 className="w-4 h-4" />} className="mb-5">
              <span className="font-semibold text-ink">{t('educator.rankings.freshStart')}</span>{" "}
              {t('educator.rankings.freshStartDesc')}
            </Alert>
          )}

          {!semuaSifar && ranked.length >= 2 && (
            /* Podium kekal komponen LiveLeaderboard (AMARAN); hanya dibungkus
               kad v4 putih di halaman ini, tanpa menyentuh fail itu. */
            <div className="bg-white border border-[#e5e9f2] rounded-[14px] p-[20px] mb-6">
              <LeaderboardPodium
                rows={ranked.slice(0, 3).map(r => ({ rank: r.rank, name: r.team_name, score: r.total_score }))}
              />
            </div>
          )}

          {ranked.length === 0 ? (
            <div className="bg-white border border-[#e5e9f2] rounded-[14px] shadow-card">
              <EmptyState
                icon={<Users className="w-6 h-6" />}
                title={t('educator.rankings.noTeamsTitle')}
                text={t('educator.rankings.noTeamsText')}
              />
            </div>
          ) : (
            <DataTable
              label={t('educator.rankings.tableLabel')}
              columns={lajur}
              rows={ranked}
              rowKey={(r) => r.team_id}
              /* Latar kepala v4 #f8f9fc: kit di luar skop, maka kelas arbitrer
                 mengatasi latar #ebeef2 kit tanpa menyentuh kit itu sendiri
                 (corak yang sama seperti tab Orang, KZ-V4-7). */
              className="[&_thead_tr]:bg-[#f8f9fc]"
              onRowClick={(r) => toggleTeam(r.team_id)}
              renderRowExtra={(r) =>
                expandedTeam === r.team_id ? (
                  <div className="py-2">
                    <div className="pl-4 sm:pl-[68px] border-l-2 border-[#ebe2ff] space-y-1">
                      {!teamMembers[r.team_id] ? <p className="text-xs text-ink-faint py-1">{t('educator.rankings.loadingMembers')}</p> :
                       teamMembers[r.team_id].length === 0 ? <p className="text-xs text-ink-faint py-1">{t('educator.rankings.noMembers')}</p> :
                       teamMembers[r.team_id].map((m: AhliKumpulan) => (
                        <div key={m.user_id} className="text-xs text-ink-muted flex items-center gap-2 py-0.5">
                          <UserIcon className="w-3 h-3 text-ink-faint"/>
                          <span>{m.profile?.display_name || m.profile?.email || m.user_id.slice(0,8)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null
              }
              halaman={halaman}
              saizHalaman={10}
              onHalaman={setHalaman}
            />
          )}

          {ranked.length > 0 && (
            <>
              {/* Nota v4: pangkat sama untuk markah seri; withRank di atas
                  sememangnya beri pangkat sama kepada markah yang seri. */}
              <p className="text-[13px] text-[#6e7f99] mt-3">
                {t('educator.rankings.tieNote')}
              </p>
              <p className="text-xs text-ink-faint mt-1">
                {t('educator.rankings.footerNote')}
              </p>
            </>
          )}
        </>
      )}
    </>
  );

  if (classId) {
    return (
      <Shell tabs={EDU_TABS}>
        <ClassShell classId={classId} current="rankings">{board}</ClassShell>
      </Shell>
    );
  }

  return (
    <Shell tabs={EDU_TABS}>
      <PageHead
        title={t('educator.rankings.pageTitle')}
        description={t('educator.rankings.pageDesc')}
      />
      {classes.length > 0 && (
        <div className="flex items-center gap-3 flex-wrap mb-5">
          <Select className="w-auto" value={classId} onChange={e => setClassId(e.target.value)} aria-label={t('educator.rankings.selectClassAria')}>
            <option value="">{t('educator.rankings.selectClass')}</option>
            {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
      )}
      <div className="bg-white border border-[#e5e9f2] rounded-[14px] shadow-card">
        <EmptyState
          icon={<BarChart3 className="w-6 h-6" />}
          title={t('educator.rankings.pickTitle')}
          text={t('educator.rankings.pickText')}
        />
      </div>
    </Shell>
  );
}

export default function Rankings() {
  const { t } = useBahasa();
  return <Suspense fallback={<p>{t('common.loadingDots')}</p>}><RankingsInner /></Suspense>;
}
