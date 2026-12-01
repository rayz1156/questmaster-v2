"use client";
/**
 * Kedudukan individu pelajar untuk tab Kedudukan pendidik (KZ-V4-9).
 *
 * Menerima baris `ClassIndividualScore` sedia dimuatkan oleh page.tsx daripada
 * `listClassIndividualScores` (VIEW qm_class_individual_scores); komponen ini
 * tidak membuat pertanyaan sendiri. `pangkatIndividu` dan `segmenLalai`
 * adalah fungsi tulen yang dieksport supaya page.tsx dan ujian sendiri dapat
 * menilai kod yang sama (page.tsx tidak boleh dieksport apa-apa selain
 * default, pengajaran KZ-V4-7).
 *
 * user_id dan e-mel tidak dipaparkan; nama kosong digantikan teks i18n.
 */
import { LeaderboardPodium } from "@/components/LiveLeaderboard";
import { DataTable, EmptyState, type DataColumn } from "@/components/ui";
import { useBahasa } from "@/lib/i18n/BahasaProvider";
import type { ClassIndividualScore } from "@/lib/data";
import type { ReactNode } from "react";
import { Users } from "lucide-react";

export type BarisBerpangkat = ClassIndividualScore & { rank: number };

/**
 * Tambah pangkat bersaing: markah seri berkongsi pangkat yang sama dan
 * pangkat seterusnya melompat (1, 1, 3). Senarai disusun menurun mengikut
 * total_score supaya fungsi kekal betul walaupun pemanggil lupa menyusun.
 */
export function pangkatIndividu(baris: ClassIndividualScore[]): BarisBerpangkat[] {
  const susun = [...baris].sort((a, b) => (b.total_score || 0) - (a.total_score || 0));
  let skorTerkini: number | null = null;
  let pangkatTerkini = 0;
  return susun.map((r, i) => {
    const skor = r.total_score || 0;
    const rank = skorTerkini !== null && skor === skorTerkini ? pangkatTerkini : i + 1;
    skorTerkini = skor;
    pangkatTerkini = rank;
    return { ...r, rank };
  });
}

/**
 * Lalai segmen: Pasukan jika sekurang-kurangnya satu pasukan mempunyai mata;
 * jika tidak, Individu (kelas Boss tanpa pasukan aktif).
 */
export function segmenLalai(barisPasukan: { total_score: number }[]): "pasukan" | "individu" {
  return barisPasukan.some((r) => (r.total_score || 0) > 0) ? "pasukan" : "individu";
}

/** Kepala lajur v4: 12px, huruf besar, #6e7f99 (corak KZ-V4-7/-8). */
function KepalaV4({ children }: { children: ReactNode }) {
  return (
    <span className="text-[12px] font-semibold uppercase tracking-wide text-[#6e7f99]">
      {children}
    </span>
  );
}

/** Dua huruf pertama sebagai inisial avatar bulat. */
function inisial(nama: string): string {
  const kata = nama.trim().split(/\s+/).filter(Boolean);
  if (kata.length === 0) return "?";
  return kata.slice(0, 2).map((k) => k[0]!.toUpperCase()).join("");
}

export default function KedudukanIndividuV4({ baris }: { baris: ClassIndividualScore[] }) {
  const { t } = useBahasa();
  const berpangkat = pangkatIndividu(baris);
  const bermain = berpangkat.filter((r) => (r.total_score || 0) > 0);
  const kosong = berpangkat.length === 0 || bermain.length === 0;

  const lajur: DataColumn<BarisBerpangkat>[] = [
    {
      key: "rank",
      header: <KepalaV4>{t("educator.rankings.colRank")}</KepalaV4>,
      render: (r) => (
        <span className="flex items-center gap-1.5 text-[14px] font-semibold text-ink tabular-nums">
          {r.rank}
          {r.rank === 1 && <span className="w-1.5 h-1.5 rounded-full bg-[#E3B341]" aria-hidden="true" />}
        </span>
      ),
    },
    {
      key: "pelajar",
      header: <KepalaV4>{t("educator.rankings.colStudent")}</KepalaV4>,
      render: (r) => {
        const nama = (r.display_name || "").trim();
        const papar = nama || t("educator.rankings.studentFallback");
        return (
          <span className="flex items-center gap-3 py-3">
            <span
              className="w-8 h-8 rounded-full bg-[#f2ecff] text-[#5a2bd6] flex items-center justify-center text-[12px] font-semibold shrink-0"
              aria-hidden="true"
            >
              {inisial(papar)}
            </span>
            <span className="text-[15px] font-bold text-[#1f2b3a] truncate">{papar}</span>
          </span>
        );
      },
    },
    {
      key: "live",
      header: <KepalaV4>{t("educator.rankings.colLiveQuiz")}</KepalaV4>,
      hideOnMobile: true,
      className: "text-right",
      render: (r) => (
        <span className="text-[13px] text-ink-faint tabular-nums">{r.live_score ?? 0}</span>
      ),
    },
    {
      key: "aktiviti",
      header: <KepalaV4>{t("educator.rankings.colActivities")}</KepalaV4>,
      hideOnMobile: true,
      className: "text-right",
      render: (r) => (
        <span className="text-[13px] text-ink-faint tabular-nums">{r.task_score ?? 0}</span>
      ),
    },
    {
      key: "pelarasan",
      header: <KepalaV4>{t("educator.rankings.colAdjustment")}</KepalaV4>,
      hideOnMobile: true,
      className: "text-right",
      render: (r) => (
        <span className="text-[13px] text-ink-faint tabular-nums">{r.adjustment_score ?? 0}</span>
      ),
    },
    {
      key: "jumlah",
      header: <KepalaV4>{t("educator.rankings.colTotal")}</KepalaV4>,
      className: "text-right",
      render: (r) => (
        <span className="text-[15px] font-bold text-[#1f2b3a] tabular-nums">{r.total_score ?? 0}</span>
      ),
    },
  ];

  if (kosong) {
    return (
      <div className="bg-white border border-[#e5e9f2] rounded-[14px] shadow-card">
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title={t("educator.rankings.noStudentsTitle")}
          text={t("educator.rankings.noStudentsText")}
        />
      </div>
    );
  }

  return (
    <>
      {/* Podium dibungkus kad v4 seperti KZ-V4-8; komponen LiveLeaderboard
          tidak diubah. Hanya bila >= 2 pelajar dengan total_score > 0. */}
      {bermain.length >= 2 && (
        <div className="bg-white border border-[#e5e9f2] rounded-[14px] p-[20px] mb-6">
          <LeaderboardPodium
            rows={bermain.slice(0, 3).map((r) => ({
              rank: r.rank,
              name: (r.display_name || "").trim() || t("educator.rankings.studentFallback"),
              score: r.total_score || 0,
            }))}
          />
        </div>
      )}
      <DataTable
        label={t("educator.rankings.tableLabelIndividu")}
        columns={lajur}
        rows={berpangkat}
        rowKey={(r) => r.user_id}
        className="[&_thead_tr]:bg-[#f8f9fc]"
        halaman={1}
        saizHalaman={10}
      />
    </>
  );
}
