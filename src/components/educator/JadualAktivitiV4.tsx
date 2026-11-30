"use client";

/**
 * Jadual aktiviti dalam tab kelas (KZ-V4-6, reka bentuk v4).
 *
 * Dipakai oleh /educator/activities?classId=<id>. Cabang Library halaman itu
 * kekal guna grid kad projek; jadual ini hanya untuk paparan dalam kelas.
 * Lencana status, sisa hari dan menu baris (RowMenu) adalah entiti sedia ada
 * yang dipindahkan ke sini supaya page.tsx dan kad Library berkongsi satu
 * takrif. Fungsi susunAktiviti dan kiraStatus dieksport untuk ujian
 * (scripts/selftest-kzv4-6.ts menilainya terus daripada sumber ini).
 */

import Link from "next/link";
import type { Hunt } from "@/lib/types";
import { LOKAL } from "@/lib/i18n";
import { Badge } from "@/components/ui";
import RowMenu, { type RowMenuItem } from "@/components/ui/RowMenu";
import { useBahasa, type FungsiT } from "@/lib/i18n/BahasaProvider";

/** Lencana status aktiviti ikut status sebenar (Active/Draft/Archived). */
export function LencanaStatus({ status, t }: { status?: string | null; t: FungsiT }) {
  const s = String(status || "draft").toLowerCase();
  if (s === "active") return <Badge variant="dot" warna="green">{t("participant.statusActive")}</Badge>;
  if (s === "archived") return <Badge variant="dim" warna="gray">{t("participant.statusArchived")}</Badge>;
  return <Badge variant="dim" warna="yellow">{t("participant.statusDraft")}</Badge>;
}

/** Sisa hari sehingga end_at; null bila tiada tarikh (tiada lencana masa). */
export function sisaHari(endAt?: string | null): number | undefined {
  if (!endAt) return undefined;
  const ms = new Date(endAt).getTime() - Date.now();
  return Math.ceil(ms / 86400000);
}

/** Kedudukan kumpulan status: aktif dahulu, kemudian draf, kemudian diarkib. */
function kedudukanStatus(status?: string | null): number {
  const s = String(status || "draft").toLowerCase();
  if (s === "active") return 0;
  if (s === "archived") return 2;
  return 1;
}

/**
 * Susunan lalai jadual: aktif, draf, diarkib; dalam kumpulan end_at terdekat
 * dahulu (timestamp menaik), null di hujung. Fungsi tulen, tidak mengubah input.
 */
export function susunAktiviti<T extends Pick<Hunt, "status" | "end_at">>(senarai: T[]): T[] {
  const masa = (h: T) => {
    const t = h.end_at ? new Date(h.end_at).getTime() : NaN;
    // Tarikh tidak sah dianggap tiada tarikh supaya tidak mengelirukan susunan.
    return Number.isFinite(t) ? t : null;
  };
  return senarai.slice().sort((a, b) => {
    const bezaKumpulan = kedudukanStatus(a.status) - kedudukanStatus(b.status);
    if (bezaKumpulan !== 0) return bezaKumpulan;
    const ma = masa(a);
    const mb = masa(b);
    // Null (tiada end_at) sentiasa di hujung kumpulan.
    if (ma === null) return mb === null ? 0 : 1;
    if (mb === null) return -1;
    return ma - mb;
  });
}

/** Kiraan cip status: berapa aktiviti setiap status, all = jumlah. Fungsi tulen. */
export function kiraStatus(senarai: Pick<Hunt, "status">[]): { all: number; active: number; draft: number; archived: number } {
  const kira = { all: senarai.length, active: 0, draft: 0, archived: 0 };
  for (const h of senarai) {
    const s = String(h.status || "draft").toLowerCase();
    if (s === "active") kira.active++;
    else if (s === "archived") kira.archived++;
    else kira.draft++;
  }
  return kira;
}

export default function JadualAktivitiV4({
  hunts,
  menuFor,
}: {
  hunts: Hunt[];
  menuFor: (h: Hunt) => RowMenuItem[];
}) {
  const { t, bahasa } = useBahasa();

  return (
    <div className="bg-white border border-[#e5e9f2] rounded-[14px] overflow-x-auto">
      <table className="w-full text-[14px]">
        <thead className="text-[12px] uppercase tracking-wide text-[#6e7f99] bg-[#f8f9fc] border-b border-[#e5e9f2]">
          <tr>
            <th className="pl-4 pr-3 py-2.5 text-left font-semibold">{t("educator.activities.colActivity")}</th>
            <th className="px-3 py-2.5 text-left font-semibold">{t("educator.activities.colPoints")}</th>
            {/* Lajur tarikh tutup disorok bawah 768px (md) seperti spec. */}
            <th className="px-3 py-2.5 text-left font-semibold hidden md:table-cell">{t("educator.activities.colClosing")}</th>
            <th className="px-3 py-2.5 text-left font-semibold">{t("educator.activities.colStatus")}</th>
            <th className="pl-3 pr-4 py-2.5 text-right font-semibold">{t("educator.activities.colActions")}</th>
          </tr>
        </thead>
        <tbody>
          {hunts.map((h) => {
            const sisa = sisaHari(h.end_at);
            return (
              <tr key={h.id} className="border-b border-[#eef0f5] last:border-0 hover:bg-[#faf8ff] transition">
                <td className="pl-4 pr-3 py-3">
                  <Link href={`/educator/activities/${h.id}`} className="block font-bold text-[15px] text-[#1f2b3a] hover:text-brand-purple truncate max-w-[22rem]">
                    {h.title}
                  </Link>
                  {h.description ? (
                    <p className="text-[13px] text-[#6e7f99] truncate max-w-[22rem]">{h.description}</p>
                  ) : null}
                </td>
                <td className="px-3 py-3">
                  <Badge variant="dim" warna="purple">{t("participant.ptsBadge", { n: h.points ?? 0 })}</Badge>
                </td>
                <td className="px-3 py-3 hidden md:table-cell">
                  {h.end_at ? (
                    <>
                      <div className="text-[#364a63] whitespace-nowrap">
                        {new Date(h.end_at).toLocaleDateString(LOKAL[bahasa], { day: "numeric", month: "short", year: "numeric" })}
                      </div>
                      <div className="text-[12px] text-[#6e7f99]">
                        {sisa !== undefined && sisa <= 0 ? t("papan.ended") : t("ui.daysLeft", { n: sisa ?? 0 })}
                      </div>
                    </>
                  ) : (
                    <span className="text-[#6e7f99]">-</span>
                  )}
                </td>
                <td className="px-3 py-3">
                  <LencanaStatus status={h.status} t={t} />
                </td>
                <td className="pl-3 pr-4 py-3">
                  <div className="flex items-center justify-end">
                    <RowMenu items={menuFor(h)} label={t("ui.activityActions")} />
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
