"use client";
/**
 * Blok ringkasan kelas v4 (KZ-V4-3) untuk tab Gambaran kelas pendidik.
 *
 * Dua tingkat:
 *   1. Jalur statistik empat lajur (dua lajur bawah 1024px, satu lajur
 *      bawah 640px, jarak 20px): PELAJAR, PASUKAN, AKTIVITI DIBUKA.
 *      Kad PURATA MARKAH sengaja tidak dibina (tiada data peratus yang
 *      boleh dipercayai; lihat laporan KZ-V4-3).
 *   2. Baris dua lajur (kiri ~60% kanan 40%, satu lajur bawah 1024px):
 *      "Aktiviti akan datang" dan "Pasukan teratas".
 *
 * Peraturan tiket:
 *   - Kad PASUKAN disorok bila pasukan 0 (bukan memaparkan sifar palsu);
 *     PELAJAR dan AKTIVITI DIBUKA sah bernilai 0.
 *   - Kad "Pasukan teratas" disorok bila tiada mata pasukan; kad aktiviti
 *     memenuhi lebar. Pendidik sentiasa nampak mata walaupun papan pendahulu
 *     disorok daripada pelajar, dengan nota kecil.
 *   - Semua data datang sebagai props; halaman memuatkan semuanya secara
 *     selari dengan Promise.allSettled supaya kegagalan satu sumber tidak
 *     merosakkan halaman.
 *   - Tiada dangerouslySetInnerHTML: nama aktiviti dan pasukan dipaparkan
 *     sebagai teks biasa.
 */
import type { Hunt, ClassTeamScore } from "@/lib/data";
import { LOKAL, type Bahasa } from "@/lib/i18n";
import type { FungsiT } from "@/lib/i18n/BahasaProvider";

/** Lajur qm_hunts yang blok ini baca (kunci jawapan tidak wujud di sini). */
export type AktivitiRingkas = Pick<Hunt, "id" | "title" | "status" | "start_at" | "end_at">;

/**
 * Susun aktiviti akan datang: tapis status 'active', end_at paling dekat
 * dahulu, yang tiada end_at di hujung, maksimum `maks` baris. Fungsi tulen
 * supaya skrip ujian (scripts/selftest-kzv4-3.ts) boleh memanggilnya tanpa
 * pelayar.
 */
export function susunAktivitiAkanDatang<T extends AktivitiRingkas>(senarai: T[], maks: number = 5): T[] {
  const masaAkhir = (x?: string | null): number | null => {
    if (!x) return null;
    const t = Date.parse(x);
    return Number.isNaN(t) ? null : t;
  };
  return senarai
    .filter((a) => a.status === "active")
    .slice()
    .sort((a, b) => {
      const ta = masaAkhir(a.end_at);
      const tb = masaAkhir(b.end_at);
      if (ta == null && tb == null) return 0;
      if (ta == null) return 1;
      if (tb == null) return -1;
      return ta - tb;
    })
    .slice(0, Math.max(0, maks));
}

/**
 * "Kira-kira N ahli setiap pasukan": bulat(pelajar / pasukan). Pasukan 0
 * memulangkan 0; pemanggil menyemak sifar sebelum memaparkan kad supaya
 * kad disorok, bukan memaparkan sifar palsu.
 */
export function kiraAhliSetiapPasukan(pelajar: number, pasukan: number): number {
  if (pasukan <= 0) return 0;
  return Math.round(pelajar / pasukan);
}

// Format tarikh ikut bahasa semasa (ms-MY / en-GB).
function formatTarikh(iso: string, bahasa: Bahasa): string {
  try {
    return new Date(iso).toLocaleDateString(LOKAL[bahasa], { month: "short", day: "numeric", year: "numeric" });
  } catch { return iso; }
}

// Lencana baris aktiviti: "Tutup <tarikh>" bila end_at ada; "Dibuka <tarikh>"
// bila hanya start_at pada masa depan; tiada lencana bila kedua-duanya tiada.
function teksLencana(a: AktivitiRingkas, bahasa: Bahasa, t: FungsiT): string | null {
  if (a.end_at) {
    return t("educator.classDetail.upcomingCloses", { tarikh: formatTarikh(a.end_at, bahasa) });
  }
  if (a.start_at) {
    const mula = Date.parse(a.start_at);
    if (!Number.isNaN(mula) && mula > Date.now()) {
      return t("educator.classDetail.upcomingOpens", { tarikh: formatTarikh(a.start_at, bahasa) });
    }
  }
  return null;
}

/** Kad statistik v4: gaya sama seperti kad "perlu tindakan" KZ-V4-2. */
function KadStatistik({ label, warna, nilai, huraian }: { label: string; warna: string; nilai: number; huraian: string }) {
  return (
    <div className="bg-white border border-[#e5e9f2] rounded-[14px] p-[20px]">
      <div className="text-[13px] font-bold uppercase tracking-wide" style={{ color: warna }}>{label}</div>
      <div className="text-[32px] font-bold text-[#1f2b3a] leading-tight my-1">{nilai}</div>
      <div className="text-[14px] text-[#526484]">{huraian}</div>
    </div>
  );
}

export default function RingkasanKelasV4({
  classId,
  bilPelajar,
  bilPasukan,
  aktiviti,
  markahPasukan,
  bahasa,
  t,
  leaderboardVisible,
}: {
  /** Id kelas untuk pautan tab Aktiviti dan Kedudukan. */
  classId: string;
  bilPelajar: number;
  bilPasukan: number;
  aktiviti: AktivitiRingkas[];
  /** Sudah tersusun ikut total_score (listClassTeamScores). */
  markahPasukan: ClassTeamScore[];
  bahasa: Bahasa;
  t: FungsiT;
  /** false bila papan pendahulu disorok daripada pelajar; pendidik tetap nampak. */
  leaderboardVisible: boolean;
}) {
  const akanDatang = susunAktivitiAkanDatang(aktiviti, 5);
  const bilAktivitiDibuka = aktiviti.filter((a) => a.status === "active").length;
  const purataAhli = kiraAhliSetiapPasukan(bilPelajar, bilPasukan);
  // Kad pasukan hanya bermakna bila kelas ada pasukan.
  const paparKadPasukan = bilPasukan > 0;
  // Kad pasukan teratas hanya bila ada mata; jika tidak, kad aktiviti
  // memenuhi lebar penuh.
  const paparKadTeratas = markahPasukan.length > 0;

  return (
    <div className="mb-4">
      {/* Jalur statistik: empat lajur reka bentuk, dua bawah 1024px,
          satu bawah 640px, jarak 20px. Kad purata markah tidak dibina. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <KadStatistik
          label={t("educator.classDetail.statStudentsLabel")}
          warna="#854fff"
          nilai={bilPelajar}
          huraian={t("educator.classDetail.statStudentsDesc")}
        />
        {paparKadPasukan && (
          <KadStatistik
            label={t("educator.classDetail.statTeamsLabel")}
            warna="#2f6fde"
            nilai={bilPasukan}
            huraian={t("educator.classDetail.statTeamsDesc", { n: purataAhli })}
          />
        )}
        <KadStatistik
          label={t("educator.classDetail.statActivitiesLabel")}
          warna="#1f9254"
          nilai={bilAktivitiDibuka}
          huraian={t("educator.classDetail.statActivitiesDesc")}
        />
      </div>

      {/* Baris dua lajur: kiri ~60% kanan 40%, satu lajur bawah 1024px. */}
      <div className={`mt-5 grid grid-cols-1 gap-5 ${paparKadTeratas ? "lg:grid-cols-[3fr_2fr]" : ""}`}>
        {/* Aktiviti akan datang: 5 aktiviti aktif, end_at paling dekat dahulu. */}
        <div className="bg-white border border-[#e5e9f2] rounded-[14px] p-[20px]">
          <h3 className="text-[19px] font-bold text-ink">{t("educator.classDetail.upcomingTitle")}</h3>
          {akanDatang.length === 0 ? (
            <div className="mt-3">
              <p className="text-[14px] text-[#526484]">{t("educator.classDetail.upcomingEmpty")}</p>
              <a href={`/educator/activities?classId=${encodeURIComponent(classId)}`} className="inline-block mt-2 text-[13px] font-bold text-brand-purple hover:underline">
                {t("educator.classDetail.upcomingBrowse")}
              </a>
            </div>
          ) : (
            <div className="mt-3 divide-y divide-hairline">
              {akanDatang.map((a) => {
                const lencana = teksLencana(a, bahasa, t);
                return (
                  <a
                    key={a.id}
                    href={`/educator/activities/${a.id}`}
                    className="flex items-center justify-between gap-3 py-2.5 min-w-0 hover:bg-[#f8f9fc] rounded-[10px] px-2 -mx-2 transition"
                  >
                    <span className="text-[15px] font-bold text-ink truncate min-w-0">{a.title}</span>
                    {lencana && <span className="text-[12px] text-ink-faint shrink-0">{lencana}</span>}
                  </a>
                );
              })}
            </div>
          )}
        </div>

        {/* Pasukan teratas: 5 teratas ikut total_score (sudah tersusun). */}
        {paparKadTeratas && (
          <div className="bg-white border border-[#e5e9f2] rounded-[14px] p-[20px]">
            <h3 className="text-[19px] font-bold text-ink">{t("educator.classDetail.topTeamsTitle")}</h3>
            {!leaderboardVisible && (
              <p className="text-[12px] text-ink-faint mt-0.5">{t("educator.classDetail.topTeamsHidden")}</p>
            )}
            <div className="mt-3 divide-y divide-hairline">
              {markahPasukan.slice(0, 5).map((m, i) => (
                <div key={m.team_id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-[14px] font-bold text-ink truncate min-w-0">{i + 1}. {m.team_name}</span>
                  <span className="text-[14px] font-bold text-ink-faint shrink-0">{m.total_score}</span>
                </div>
              ))}
            </div>
            <a
              href={`/educator/rankings?classId=${encodeURIComponent(classId)}`}
              className="inline-block mt-3 text-[13px] font-bold text-brand-purple hover:underline"
            >
              {t("educator.classDetail.topTeamsFull")}
            </a>
          </div>
        )}
      </div>
    </div>
  );
}