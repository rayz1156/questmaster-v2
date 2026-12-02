"use client";
import { useEffect, useState } from "react";
import { Target, ChevronDown, ChevronUp, Settings } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { useBahasa } from "@/lib/i18n/BahasaProvider";
import { terjemahBilangan } from "@/lib/i18n";
import Link from "next/link";

type Bucket = "mastered" | "developing" | "struggling" | "not_attempted";

type OutcomeRow = {
  outcome_id: string;
  code: string | null;
  label: string;
  description: string | null;
  tagged_challenges: number;
  mastered_students: number;
  developing_students: number;
  struggling_students: number;
  not_attempted_students: number;
  avg_mastery_pct: number | null;
};

type StudentOutcome = {
  outcome_id: string;
  approved: number;
  rejected: number;
  scored: number;
  total: number;
  mastery_pct: number | null;
  bucket: Bucket;
};

type StudentRow = {
  user_id: string;
  name: string;
  outcomes: StudentOutcome[];
  mastered_count: number;
  struggling_count: number;
};

type Payload = {
  class_id: string;
  totals: { outcomes: number; tagged_challenges: number; students: number };
  outcomes: OutcomeRow[];
  students: StudentRow[];
  generated_at: string;
};

function bucketStyle(b: Bucket | undefined) {
  if (b === "mastered") return "bg-emerald-500 text-white";
  if (b === "developing") return "bg-amber-400 text-white";
  if (b === "struggling") return "bg-rose-500 text-white";
  return "bg-[#f5f6fa] text-[#6e7f99]";
}

export default function MasteryPanel({ classId }: { classId: string | null }) {
  const { t, bahasa } = useBahasa();
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  // Label bucket mengikut bahasa pengguna.
  const bucketLabel = (b: Bucket | undefined) =>
    b === "mastered" ? t("analytics.mastery.bucketMastered")
    : b === "developing" ? t("analytics.mastery.bucketDeveloping")
    : b === "struggling" ? t("analytics.mastery.bucketStruggling")
    : t("analytics.mastery.bucketNotAttempted");

  useEffect(() => {
    let cancelled = false;
    if (!classId || classId === "all") { setData(null); return; }
    (async () => {
      try {
        setError(null);
        setLoading(true);
        const { data: { session } } = await supabase.auth.getSession();
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`;
        const res = await fetch(`/api/analytics/mastery?class_id=${encodeURIComponent(classId)}`, { headers });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
        if (!cancelled) setData(j.data as Payload);
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : t("analytics.loadFailed"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [classId, t]);

  const outcomes = data?.outcomes ?? [];
  const students = data?.students ?? [];

  return (
    <div className="rounded-[14px] border border-[#e5e9f2] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] overflow-hidden">
      <div className="flex items-center justify-between gap-3 p-4 border-b border-[#e5e9f2]">
        <div>
          <div className="flex items-center gap-2 text-[15px] font-bold text-[#1f2b3a]">
            <Target className="w-4 h-4 text-indigo-500" /> {t("analytics.mastery.title")} <span className="ml-2 inline-flex items-center justify-center w-6 h-6 rounded-[10px] bg-[#f2ecff] text-[#5a2bd6] text-xs font-semibold align-middle" aria-label={t('analytics.levelBadge', { n: 4 })}>4</span>
          </div>
          <div className="text-xs text-ink-faint mt-0.5">
            {loading ? t("common.loadingDots") : data
              ? t("analytics.mastery.summary", { hasil: data.totals.outcomes, tag: data.totals.tagged_challenges, pelajar: data.totals.students })
              : t("analytics.mastery.selectClass")}
          </div>
        </div>
        {classId && (
          <Link
            href={`/educator/outcomes?class_id=${encodeURIComponent(classId)}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-[10px] ring-1 ring-inset ring-[#e5e9f2] text-[#526484] hover:bg-[#f5f6fa]"
          >
            <Settings className="w-3.5 h-3.5" /> {t("analytics.mastery.manage")}
          </Link>
        )}
      </div>
      {error && <div className="p-4 text-sm text-rose-600">{error}</div>}

      {data && data.totals.outcomes === 0 && (
        <div className="p-6 text-center">
          <div className="text-sm text-[#526484]">{t("analytics.mastery.noOutcomes")}</div>
          <div className="text-xs text-ink-faint mt-1">{t("analytics.mastery.noOutcomesHint")}</div>
          {classId && (
            <Link
              href={`/educator/outcomes?class_id=${encodeURIComponent(classId)}`}
              className="inline-flex items-center gap-1.5 mt-3 text-xs font-medium px-3 py-1.5 rounded-[10px] bg-gradient-to-r from-violet-600 to-indigo-600 text-white"
            >
              <Settings className="w-3.5 h-3.5" /> {t("analytics.mastery.setUp")}
            </Link>
          )}
        </div>
      )}

      {data && data.totals.outcomes > 0 && (
        <>
          <div className="p-4 border-b border-[#e5e9f2]">
            <div className="text-xs font-semibold uppercase tracking-wide text-ink-faint mb-2">{t("analytics.mastery.overviewTitle")}</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {outcomes.map((o) => (
                <div key={o.outcome_id} className="rounded-[10px] border border-[#e5e9f2] bg-white p-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#1f2b3a] truncate">
                        {o.code ? <span className="text-ink-faint mr-1">{o.code}</span> : null}{o.label}
                      </div>
                      <div className="text-xs text-ink-faint mt-0.5">{terjemahBilangan(bahasa, "analytics.mastery.taggedOne", "analytics.mastery.taggedOther", o.tagged_challenges, { n: o.tagged_challenges })}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-semibold text-[#1f2b3a]">{o.avg_mastery_pct ?? "-"}{o.avg_mastery_pct !== null ? "%" : ""}</div>
                      <div className="text-[10px] text-ink-faint">{t("analytics.mastery.avgMastery")}</div>
                    </div>
                  </div>
                  <div className="mt-2 flex h-1.5 w-full rounded-full overflow-hidden bg-[#f5f6fa]">
                    {(() => {
                      const total = o.mastered_students + o.developing_students + o.struggling_students + o.not_attempted_students;
                      if (total === 0) return null;
                      const pct = (n: number) => `${(n / total) * 100}%`;
                      return (
                        <>
                          <div style={{ width: pct(o.mastered_students) }} className="bg-emerald-500" />
                          <div style={{ width: pct(o.developing_students) }} className="bg-amber-400" />
                          <div style={{ width: pct(o.struggling_students) }} className="bg-rose-500" />
                          <div style={{ width: pct(o.not_attempted_students) }} className="bg-[#e5e9f2]" />
                        </>
                      );
                    })()}
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-[10px] text-ink-faint">
                    <span><span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-1 align-middle" />{t("analytics.mastery.legendMastered", { n: o.mastered_students })}</span>
                    <span><span className="inline-block w-2 h-2 rounded-full bg-amber-400 mr-1 align-middle" />{t("analytics.mastery.legendDeveloping", { n: o.developing_students })}</span>
                    <span><span className="inline-block w-2 h-2 rounded-full bg-rose-500 mr-1 align-middle" />{t("analytics.mastery.legendStruggling", { n: o.struggling_students })}</span>
                    <span><span className="inline-block w-2 h-2 rounded-full bg-[#e5e9f2] mr-1 align-middle" />{t("analytics.mastery.legendNotAttempted", { n: o.not_attempted_students })}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-ink-faint mb-2">{t("analytics.mastery.matrixTitle")}</div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs">
                <thead>
                  <tr>
                    <th className="text-left px-2 py-1.5 text-ink-faint font-medium sticky left-0 bg-white">{t("analytics.mastery.colStudent")}</th>
                    {outcomes.map((o) => (
                      <th key={o.outcome_id} className="px-2 py-1.5 text-ink-faint font-medium text-center min-w-[5rem]" title={o.label}>
                        {o.code || o.label.slice(0, 14)}
                      </th>
                    ))}
                    <th className="px-2 py-1.5 text-ink-faint font-medium text-right">{t("analytics.mastery.colMastered")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e5e9f2]">
                  {students.map((s) => {
                    const isOpen = !!expanded[s.user_id];
                    const byId = new Map(s.outcomes.map((o) => [o.outcome_id, o]));
                    return (
                      <>
                        <tr key={s.user_id} className="hover:bg-[#f5f6fa]">
                          <td className="px-2 py-1.5 sticky left-0 bg-white max-w-[14rem]">
                            <button
                              onClick={() => setExpanded((p) => ({ ...p, [s.user_id]: !p[s.user_id] }))}
                              className="inline-flex items-center gap-1 text-[#1f2b3a] font-medium truncate"
                            >
                              {isOpen ? <ChevronUp className="w-3 h-3 text-ink-faint" /> : <ChevronDown className="w-3 h-3 text-ink-faint" />}
                              <span className="truncate">{s.name}</span>
                            </button>
                          </td>
                          {outcomes.map((o) => {
                            const c = byId.get(o.outcome_id);
                            return (
                              <td key={o.outcome_id} className="px-1 py-1.5 text-center">
                                <span
                                  title={t("analytics.mastery.cellTitle", {
                                    bucket: bucketLabel(c?.bucket),
                                    pct: c && c.mastery_pct !== null ? c.mastery_pct : 0,
                                    lulus: c?.approved ?? 0,
                                    jumlah: c?.scored ?? 0,
                                  })}
                                  className={`inline-flex items-center justify-center w-8 h-5 rounded text-[10px] font-semibold ${bucketStyle(c?.bucket)}`}
                                >
                                  {c && c.mastery_pct !== null ? `${c.mastery_pct}` : "-"}
                                </span>
                              </td>
                            );
                          })}
                          <td className="px-2 py-1.5 text-right text-[#526484]">{s.mastered_count}/{outcomes.length}</td>
                        </tr>
                        {isOpen && (
                          <tr key={s.user_id + ":d"}>
                            <td colSpan={outcomes.length + 2} className="px-2 py-2 bg-[#f5f6fa]">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-1 text-[11px]">
                                {outcomes.map((o) => {
                                  const c = byId.get(o.outcome_id);
                                  return (
                                    <div key={o.outcome_id} className="flex items-center justify-between gap-2">
                                      <span className="truncate text-[#526484]">{o.code ? `${o.code} ` : ""}{o.label}</span>
                                      <span className="text-ink-faint shrink-0">
                                        {c ? t("analytics.mastery.detailLine", {
                                          lulus: c.approved,
                                          jumlah: c.scored,
                                          penguasaan: `${c.mastery_pct ?? "-"}${c.mastery_pct !== null ? "%" : ""}`,
                                          bucket: bucketLabel(c.bucket),
                                        }) : "-"}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
