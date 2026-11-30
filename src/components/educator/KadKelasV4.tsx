"use client";

/**
 * Kad kelas pendidik, reka bentuk v4 (KZ-V4-2).
 *
 * Satu kad dalam grid kelas pendidik: petak inisial 44px, nama kelas,
 * meta peranan, cip kod dengan butang salin, bar penglibatan 8px dan
 * butang "Buka kelas" / "Hos kuiz". Menu elipsis (pin, salin kod,
 * duplikasi, tinggalkan, padam) dikekalkan melalui RowMenu sedia ada.
 */

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, Pin, Play } from "lucide-react";
import { inisial, warnaIndeks } from "@/lib/papanPemukaPeserta";
import { useBahasa, type FungsiT } from "@/lib/i18n/BahasaProvider";
import RowMenu, { type RowMenuItem } from "@/components/ui/RowMenu";
import type { EducatorClassRow } from "@/lib/types";

// Label peranan pendidik ikut bahasa skrin; nilai teknikal role tidak diubah.
export function roleLabel(role: string, t: FungsiT): string {
  if (role === "owner") return t("educator.classes.roleOwner");
  if (role === "co-creator" || role === "co_creator") return t("educator.classes.roleCocreator");
  if (role === "co-educator" || role === "co_educator") return t("educator.classes.roleCoeducator");
  return role;
}

// UMPAN: hari maksimum sebelum aktiviti dianggap rendah/sifar.
const HARI_SEGAR = 7;
const HARI_LAMA = 30;

export type KadKelasV4Props = {
  kelas: EducatorClassRow;
  /** Kedudukan dalam senarai, untuk warna stabil petak inisial. */
  indeks: number;
  dipin: boolean;
  /** last_activity_at daripada qm_my_class_activity(); null tiada baris. */
  lastActivity: string | null;
  /** Item menu elipsis sedia ada (pin, salin, duplikasi, tinggalkan, padam). */
  menuItems: RowMenuItem[];
};

/**
 * Peratus penglibatan daripada last_activity_at: <=7 hari penuh,
 * menurun linear sehingga 30 hari, selepas itu dianggap rendah/sifar.
 */
export function peratusPenglibatan(lastActivity: string | null): number {
  if (!lastActivity) return 0;
  const hari = (Date.now() - new Date(lastActivity).getTime()) / 86400000;
  if (hari <= HARI_SEGAR) return 100;
  if (hari >= HARI_LAMA) return 0;
  // Turun daripada 100% pada hari 7 kepada 0% pada hari 30.
  return Math.round((1 - (hari - HARI_SEGAR) / (HARI_LAMA - HARI_SEGAR)) * 100);
}

export default function KadKelasV4({ kelas, indeks, dipin, lastActivity, menuItems }: KadKelasV4Props) {
  const { t } = useBahasa();
  const [disalin, setDisalin] = useState(false);

  const peratus = peratusPenglibatan(lastActivity);
  const lembap = peratus === 0;
  const warna = warnaIndeks(indeks);

  const salinKod = () => {
    navigator.clipboard.writeText(kelas.join_code);
    setDisalin(true);
    window.setTimeout(() => setDisalin(false), 1500);
  };

  const onSalinKod = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    salinKod();
  };

  // Label tempoh aktiviti terkini: hari ini / semalam / N hari lalu.
  let tempohLabel = t("educator.classes.engagementStale");
  if (lastActivity) {
    const hari = Math.floor((Date.now() - new Date(lastActivity).getTime()) / 86400000);
    tempohLabel = hari <= 0
      ? t("educator.classes.engagementRecent", { tempoh: t("educator.classes.today") })
      : hari === 1
        ? t("educator.classes.engagementRecent", { tempoh: t("educator.classes.yesterday1") })
        : t("educator.classes.engagementRecent", { tempoh: t("educator.classes.daysAgo", { n: hari }) });
  }

  return (
    <div className="relative bg-white border border-[#e5e9f2] rounded-[14px] p-5 flex flex-col gap-4">
      {/* Menu elipsis di penjuru kanan atas kad. */}
      <div className="absolute top-3 right-3 z-10">
        <RowMenu items={menuItems} />
      </div>

      <div className="flex items-start gap-3">
        <span
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-[15px] font-bold"
          style={{
            backgroundColor: kelas.color || warna.latar,
            color: kelas.color ? "#fff" : warna.teks,
          }}
          aria-hidden="true"
        >
          {inisial(kelas.name)}
        </span>
        <div className="min-w-0 flex-1">
          <Link
            href={`/educator/classes/${kelas.id}`}
            className="flex items-center gap-1.5 text-[18px] font-bold text-[#1f2b3a] hover:text-brand-purple transition"
          >
            <span className="truncate">{kelas.name}</span>
            {dipin && <Pin className="w-3.5 h-3.5 fill-current text-brand-purple shrink-0" aria-label={t("educator.classes.pinned")} />}
          </Link>
          <div className="text-[14px] text-[#526484] truncate">
            {roleLabel(kelas.role, t)}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <code className="code-chip text-xs">{kelas.join_code}</code>
        <button
          type="button"
          onClick={onSalinKod}
          className="text-ink-faint hover:text-brand-purple transition"
          aria-label={t("educator.classes.menuCopyCode")}
        >
          {disalin
            ? <Check width={16} height={16} />
            : <Copy width={16} height={16} />}
        </button>
      </div>

      {/* Bar penglibatan 8px; rendah/sifar ditunjukkan merah. */}
      <div>
        <div className="h-2 w-full rounded-full bg-[#efe8ff] overflow-hidden">
          <div
            className={`h-full rounded-full ${lembap ? "bg-[#e85347]" : "bg-[#854fff]"}`}
            style={{ width: `${lembap ? 6 : Math.max(peratus, 6)}%` }}
          />
        </div>
        <div className={`text-[13px] mt-1.5 ${lembap ? "text-[#b42318]" : "text-ink-muted"}`}>
          {tempohLabel}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Link
          href={`/educator/classes/${kelas.id}`}
          className="flex-1 text-center text-sm font-semibold text-[#5a2bd6] bg-[#f2ecff] hover:bg-[#e9e0ff] transition rounded-[10px] py-2 px-3"
        >
          {t("educator.classes.openClass")}
        </Link>
        <Link
          href={`/educator/live?classId=${kelas.id}`}
          className="flex items-center justify-center gap-1.5 text-sm font-semibold text-[#364a63] bg-white border border-[#dbdfea] hover:bg-[#f7f8fb] transition rounded-[10px] py-2 px-3"
        >
          <Play className="w-4 h-4" />
          {t("educator.classes.hostQuiz")}
        </Link>
      </div>
    </div>
  );
}
