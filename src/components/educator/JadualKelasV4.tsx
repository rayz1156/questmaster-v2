"use client";

/**
 * Paparan Senarai kelas pendidik (gaya butiran folder Windows), v4.
 *
 * Alternatif kepada grid KadKelasV4: satu baris setiap kelas dengan lajur
 * Nama, Peranan, Kod, Aktiviti terkini, Dicipta dan Tindakan. Klik tajuk
 * lajur untuk susun (klik lagi untuk terbalik, kali ketiga kembali ke
 * susunan asal: kelas dipin dahulu). Tindakan sama seperti kad: Buka,
 * Hos kuiz dan menu elipsis sedia ada (RowMenu).
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Check, Copy, Pin, Play } from "lucide-react";
import { inisial, warnaIndeks } from "@/lib/papanPemukaPeserta";
import { useBahasa, type FungsiT } from "@/lib/i18n/BahasaProvider";
import { LOKAL } from "@/lib/i18n";
import RowMenu, { type RowMenuItem } from "@/components/ui/RowMenu";
import type { EducatorClassRow } from "@/lib/types";
import { peratusPenglibatan, roleLabel } from "@/components/educator/KadKelasV4";

export type LajurSusun = "nama" | "aktiviti" | "dicipta";
export type ArahSusun = "naik" | "turun";

type Baris = { kelas: EducatorClassRow; indeks: number; lastActivity: string | null };

/** Susun baris ikut lajur; null = kekal susunan asal (dipin dahulu). Fungsi tulen. */
export function susunBaris<T extends Baris>(baris: T[], lajur: LajurSusun | null, arah: ArahSusun): T[] {
  if (!lajur) return baris;
  const masa = (x: string | null) => (x ? new Date(x).getTime() || 0 : 0);
  const salinan = baris.slice();
  salinan.sort((a, b) => {
    let beza = 0;
    if (lajur === "nama") beza = a.kelas.name.localeCompare(b.kelas.name, undefined, { sensitivity: "base", numeric: true });
    else if (lajur === "aktiviti") beza = masa(a.lastActivity) - masa(b.lastActivity);
    else beza = masa(a.kelas.created_at) - masa(b.kelas.created_at);
    return arah === "naik" ? beza : -beza;
  });
  return salinan;
}

function labelTempoh(lastActivity: string | null, t: FungsiT): string {
  if (!lastActivity) return t("educator.classes.engagementStale");
  const hari = Math.floor((Date.now() - new Date(lastActivity).getTime()) / 86400000);
  if (hari <= 0) return t("educator.classes.engagementRecent", { tempoh: t("educator.classes.today") });
  if (hari === 1) return t("educator.classes.engagementRecent", { tempoh: t("educator.classes.yesterday1") });
  return t("educator.classes.engagementRecent", { tempoh: t("educator.classes.daysAgo", { n: hari }) });
}

export default function JadualKelasV4({
  baris,
  dipinIds,
  menuFor,
}: {
  baris: Baris[];
  dipinIds: Set<string>;
  menuFor: (k: EducatorClassRow, dipin: boolean) => RowMenuItem[];
}) {
  const { t, bahasa } = useBahasa();
  const [lajur, setLajur] = useState<LajurSusun | null>(null);
  const [arah, setArah] = useState<ArahSusun>("naik");
  const [disalin, setDisalin] = useState<string | null>(null);

  const tersusun = useMemo(() => susunBaris(baris, lajur, arah), [baris, lajur, arah]);

  const klikLajur = (l: LajurSusun) => {
    if (lajur !== l) { setLajur(l); setArah(l === "nama" ? "naik" : "turun"); return; }
    const arahMula: ArahSusun = l === "nama" ? "naik" : "turun";
    if (arah === arahMula) setArah(arahMula === "naik" ? "turun" : "naik");
    else setLajur(null);
  };

  const salinKod = (k: EducatorClassRow) => {
    navigator.clipboard.writeText(k.join_code);
    setDisalin(k.id);
    window.setTimeout(() => setDisalin((v) => (v === k.id ? null : v)), 1500);
  };

  const Tajuk = ({ l, label, className = "" }: { l: LajurSusun; label: string; className?: string }) => (
    <th className={`px-3 py-2.5 text-left font-semibold ${className}`} aria-sort={lajur === l ? (arah === "naik" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => klikLajur(l)} className="inline-flex items-center gap-1 hover:text-[#5a2bd6] transition">
        {label}
        {lajur === l && (arah === "naik" ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />)}
      </button>
    </th>
  );

  return (
    <div className="bg-white border border-[#e5e9f2] rounded-[14px] overflow-x-auto">
      <table className="w-full text-[14px]">
        <thead className="text-[12px] uppercase tracking-wide text-[#6e7f99] bg-[#f8f9fc] border-b border-[#e5e9f2]">
          <tr>
            <Tajuk l="nama" label={t("educator.classes.colName")} className="pl-4" />
            <th className="px-3 py-2.5 text-left font-semibold hidden md:table-cell">{t("educator.classes.colRole")}</th>
            <th className="px-3 py-2.5 text-left font-semibold hidden sm:table-cell">{t("educator.classes.colCode")}</th>
            <Tajuk l="aktiviti" label={t("educator.classes.colActivity")} className="hidden lg:table-cell" />
            <Tajuk l="dicipta" label={t("educator.classes.colCreated")} className="hidden xl:table-cell" />
            <th className="px-3 py-2.5 text-right font-semibold pr-4">{t("educator.classes.colActions")}</th>
          </tr>
        </thead>
        <tbody>
          {tersusun.map(({ kelas: k, indeks, lastActivity }) => {
            const dipin = dipinIds.has(k.id);
            const warna = warnaIndeks(indeks);
            const peratus = peratusPenglibatan(lastActivity);
            const lembap = peratus === 0;
            return (
              <tr key={k.id} className="border-b border-[#eef0f5] last:border-0 hover:bg-[#faf8ff] transition">
                <td className="pl-4 pr-3 py-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-[12px] font-bold"
                      style={{ backgroundColor: k.color || warna.latar, color: k.color ? "#fff" : warna.teks }}
                      aria-hidden="true"
                    >
                      {inisial(k.name)}
                    </span>
                    <Link href={`/educator/classes/${k.id}`} className="flex items-center gap-1.5 font-semibold text-[#1f2b3a] hover:text-brand-purple min-w-0">
                      <span className="truncate max-w-[18rem]">{k.name}</span>
                      {dipin && <Pin className="w-3.5 h-3.5 fill-current text-brand-purple shrink-0" aria-label={t("educator.classes.pinned")} />}
                    </Link>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-[#526484] hidden md:table-cell whitespace-nowrap">{roleLabel(k.role, t)}</td>
                <td className="px-3 py-2.5 hidden sm:table-cell">
                  <span className="inline-flex items-center gap-1.5">
                    <code className="code-chip text-xs">{k.join_code}</code>
                    <button type="button" onClick={() => salinKod(k)} className="text-ink-faint hover:text-brand-purple" aria-label={t("educator.classes.menuCopyCode")}>
                      {disalin === k.id ? <Check width={14} height={14} /> : <Copy width={14} height={14} />}
                    </button>
                  </span>
                </td>
                <td className="px-3 py-2.5 hidden lg:table-cell">
                  <div className="flex items-center gap-2 min-w-[11rem]">
                    <div className="h-1.5 w-16 rounded-full bg-[#efe8ff] overflow-hidden shrink-0">
                      <div className={`h-full rounded-full ${lembap ? "bg-[#e85347]" : "bg-[#854fff]"}`} style={{ width: `${lembap ? 8 : Math.max(peratus, 8)}%` }} />
                    </div>
                    <span className={`text-[13px] whitespace-nowrap ${lembap ? "text-[#b42318]" : "text-ink-muted"}`}>{labelTempoh(lastActivity, t)}</span>
                  </div>
                </td>
                <td className="px-3 py-2.5 text-[#526484] hidden xl:table-cell whitespace-nowrap">
                  {new Date(k.created_at).toLocaleDateString(LOKAL[bahasa], { day: "numeric", month: "short", year: "numeric" })}
                </td>
                <td className="pl-3 pr-4 py-2.5">
                  <div className="flex items-center justify-end gap-1.5">
                    <Link href={`/educator/classes/${k.id}`} className="text-[13px] font-semibold text-[#5a2bd6] bg-[#f2ecff] hover:bg-[#e9e0ff] rounded-[8px] py-1.5 px-2.5 whitespace-nowrap">
                      {t("educator.classes.openClass")}
                    </Link>
                    <Link href={`/educator/live?classId=${k.id}`} className="hidden sm:inline-flex items-center gap-1 text-[13px] font-semibold text-[#364a63] border border-[#dbdfea] hover:bg-[#f7f8fb] rounded-[8px] py-1.5 px-2.5 whitespace-nowrap" aria-label={t("educator.classes.hostQuiz")}>
                      <Play className="w-3.5 h-3.5" />
                      <span className="hidden md:inline">{t("educator.classes.hostQuiz")}</span>
                    </Link>
                    <RowMenu items={menuFor(k, dipin)} />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
