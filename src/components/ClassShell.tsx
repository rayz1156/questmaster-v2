"use client";

/**
 * Kepala kelas yang dikongsi oleh setiap skrin dalam sesebuah kelas, rupa v4
 * (KZ-V4-1, asas KZ-022b).
 *
 * Kepala guna PageHead varian breadcrumb (laluan "Classes" 14px, nama kelas
 * 28px tebal #1f2b3a) dengan keterangan ringkas sedia ada (penerangan kelas
 * dan bilangan pelajar), cip kod kelas bergaris putus, butang salin kod
 * sedia ada, butang QR jemputan dan butang utama "Mula kuiz langsung";
 * navigasi antara halaman kelas guna Tabs kit sebagai pautan. Tab aktif
 * datang daripada prop `current` melalui prop `aktif` pada setiap item (lihat
 * Tabs) supaya tepat untuk setiap laluan kelas; halaman global yang meminjam
 * kepala ini (Activities, Live Quiz, Rankings, Teams) tidak menyalakan
 * mana-mana tab kerana ia bukan halaman kelas.
 *
 * Sembilan tab kelas:
 *   Overview, Announcements (KZ-056), People, Board, Learning Board,
 *   AI Chatroom, LNA, Certificates, Peer review
 *
 * Aliran data tidak berubah: kelas dimuat sekali (atau diterima melalui prop
 * `klass`), kod kelas disalin ke papan keratan, QR jemputan dibina daripada
 * kod kelas yang sama melalui modal sedia ada.
 */

import { useBenderaUi } from "@/lib/benderaUi";
import { useEffect, useState } from "react";
import { Copy, Check, QrCode, Play } from "lucide-react";
import { getClass, type Klass } from "@/lib/data";
import { PageHead, Tabs } from "@/components/ui";
import { PAPAR_PENILAIAN_RAKAN } from "@/lib/ciriPaparan";
import { useBahasa } from "@/lib/i18n/BahasaProvider";
import { terjemahBilangan } from "@/lib/i18n";
import type { KunciKamus } from "@/lib/i18n";
import InviteParticipantsModal from "@/components/InviteParticipantsModal";

export type ClassTabKey =
  | "overview"
  | "announcements"
  | "people"
  | "board"
  | "learning"
  | "ai-rooms"
  | "lna"
  | "certificates"
  | "peer-review"
  // Kunci yang terus diterima supaya pemanggil sedia ada (halaman global
  // Activities, Live Quiz, Rankings, Teams) tidak pecah. Tiada tab kelas
  // padan, jadi tiada tab disalakan pada halaman tersebut.
  | "activities"
  | "quizzes"
  | "rankings";

export default function ClassShell({
  classId,
  current,
  klass: klassProp,
  children,
}: {
  classId: string;
  current: ClassTabKey;
  /** Hantar kelas kalau halaman sudah memuatkannya, untuk elak pertanyaan kedua. */
  klass?: Klass | null;
  children: React.ReactNode;
}) {
  const { t, bahasa } = useBahasa();
  const [klass, setKlass] = useState<Klass | null>(klassProp ?? null);
  const [copied, setCopied] = useState(false);
  // KZ-V4-1: butang QR membuka modal QR jemputan sedia ada.
  const [qrOpen, setQrOpen] = useState(false);

  useEffect(() => {
    if (klassProp) { setKlass(klassProp); return; }
    let alive = true;
    getClass(classId)
      .then((k) => { if (alive) setKlass(k as Klass); })
      .catch(() => { /* kepala kekal senyap kalau kelas gagal dimuat */ });
    return () => { alive = false; };
  }, [classId, klassProp]);

  const semuaTab: { key: ClassTabKey; label: string; kunci: KunciKamus; href: string }[] = [
    { key: "overview", label: t("kelas.overview"), kunci: "kelas.overview", href: `/educator/classes/${classId}` },
    // KZ-056: tab Pengumuman kelas, selepas Gambaran.
    { key: "announcements", label: t("kelas.pengumuman"), kunci: "kelas.pengumuman", href: `/educator/classes/${classId}/announcements` },
    { key: "people", label: t("kelas.people"), kunci: "kelas.people", href: `/educator/classes/${classId}/people` },
    { key: "board", label: t("kelas.board"), kunci: "kelas.board", href: `/educator/classes/${classId}/board` },
    { key: "learning", label: t("kelas.learningBoard"), kunci: "kelas.learningBoard", href: `/educator/classes/${classId}/learning-board` },
    { key: "ai-rooms", label: t("kelas.aiChatroom"), kunci: "kelas.aiChatroom", href: `/educator/classes/${classId}/ai-rooms` },
    { key: "lna", label: t("kelas.lna"), kunci: "kelas.lna", href: `/educator/classes/${classId}/lna` },
    { key: "certificates", label: t("kelas.certificates"), kunci: "kelas.certificates", href: `/educator/classes/${classId}/certificates` },
    { key: "peer-review", label: t("kelas.peerReview"), kunci: "kelas.peerReview", href: `/educator/classes/${classId}/peer-review` },
  ];
  // Tab Peer review disembunyikan bersama ciri (src/lib/ciriPaparan.ts).
  // KZ-D: tab Certificates disembunyikan bila bendera ui_hide_certificates aktif.
  const { hideCertificates } = useBenderaUi();
  const tabs = semuaTab
    .filter((t) => PAPAR_PENILAIAN_RAKAN || t.key !== "peer-review")
    .filter((t) => !hideCertificates || t.key !== "certificates");

  const copyCode = async () => {
    if (!klass?.join_code) return;
    try {
      await navigator.clipboard.writeText(klass.join_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* pelayar mungkin tidak membenarkan */ }
  };

  const studentCount = (klass as unknown as { member_count?: number } | null)?.member_count;

  // Keterangan ringkas sedia ada: penerangan kelas dan bilangan pelajar.
  // KZ-040: bilangan peserta ikut jamak bahasa semasa (student/students,
  // BM tanpa jamak nahu). KZ-V4-1: cip kod kelas bergaris putus ditambah
  // di bawah keterangan.
  const huraian = [
    klass?.description || null,
    typeof studentCount === "number"
      ? terjemahBilangan(
          bahasa,
          "kelas.studentOne",
          "kelas.studentOther",
          studentCount,
          { n: studentCount }
        )
      : null,
  ]
    .filter((x) => x != null)
    .join(" · ");

  // KZ-V4-1: cip kod kelas bergaris putus (paparan sahaja; butang salin
  // sedia ada dikekalkan dalam secondaryActions).
  const cipKod = klass?.join_code ? (
    <span className="inline-flex items-center rounded-[10px] border border-dashed border-hairline bg-canvas px-3 py-1.5 font-mono text-[13px] font-bold tracking-[0.12em] text-ink">
      {klass.join_code}
    </span>
  ) : null;

  return (
    <div>
      {/* KZ-V4-1: pengepala kelas putih dengan sempadan, sebelum tab. */}
      <div className="mb-7 overflow-hidden rounded-[14px] border border-kz-line bg-white shadow-card">
        <div className="px-6 pt-6">
          <PageHead
            crumb={t("kelas.crumb")}
            name={klass?.name || t("kelas.nameFallback")}
            description={
              <>
                {huraian || undefined}
                {cipKod && <span className="mt-1.5 block">{cipKod}</span>}
              </>
            }
            secondaryActions={[
              ...(klass?.join_code
                ? [
                    {
                      label: copied ? t("kelas.codeCopied") : t("kelas.classCodeOf", { kod: klass.join_code }),
                      icon: copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />,
                      onSelect: copyCode,
                    },
                    {
                      label: t("kelas.qrCode"),
                      icon: <QrCode className="w-4 h-4" />,
                      onSelect: () => setQrOpen(true),
                    },
                  ]
                : []),
            ]}
            primaryAction={{
              label: t("nav.mulaKuizLangsung"),
              icon: <Play className="w-4 h-4" />,
              href: "/educator/live",
            }}
          />
        </div>
        <Tabs
          items={tabs.map((t) => ({ label: t.label, href: t.href, aktif: t.key === current }))}
          className="px-6"
        />
      </div>

      {/* KZ-V4-1: modal QR jemputan sedia ada, dibuka dari butang QR. */}
      {klass?.join_code && (
        <InviteParticipantsModal
          open={qrOpen}
          onClose={() => setQrOpen(false)}
          joinCode={klass.join_code}
          className={klass.name ?? ""}
        />
      )}

      {children}
    </div>
  );
}
