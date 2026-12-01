"use client";

import type { ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import Button from "./Button";
import Dropdown from "./Dropdown";

/**
 * Kepala halaman kit UI (KZ-021, nilai KZ-DS-v3).
 *
 * Padding bawah 28px. Tajuk 28px 700 ls -0.84px #364a63, atau varian
 * breadcrumb: "Students / " + nama berwarna #854fff berat 400.
 * Keterangan 14px #8094ae. Kanan: butang garis + butang utama.
 *
 * Mod telefon (KZ-V4-13B): butang utama kekal berlabel (ikon + teks) supaya
 * jelas; satu tindakan sekunder dipapar sebagai butang garis; dua atau lebih
 * masuk ke menu "..." yang dibuka ke kanan (tidak terpotong di tepi kiri).
 * Item menu dengan `href` kini menavigasi (sebelum ini diabaikan).
 */

export type PageHeadAction = {
  label: string;
  icon?: ReactNode;
  onSelect?: () => void;
  href?: string;
};

export default function PageHead({
  /** Tajuk penuh, ATAU guna `crumb` + `name` untuk varian breadcrumb. */
  title,
  crumb,
  name,
  description,
  /** Tindakan sekunder (butang garis di desktop, menu "..." di telefon). */
  secondaryActions = [],
  /** Slot butang bebas (desktop sahaja), sebagai alternatif kepada senarai. */
  actions,
  /** Butang utama; di telefon menjadi butang ikon 44px. */
  primaryAction,
  primaryLabel,
  primaryIcon,
  onPrimary,
  primaryHref,
  className = "",
}: {
  title?: ReactNode;
  crumb?: string;
  name?: string;
  description?: ReactNode;
  secondaryActions?: PageHeadAction[];
  /** Antara lama: hantar `actions` bebas untuk butang penuh. */
  actions?: ReactNode;
  primaryAction?: PageHeadAction;
  primaryLabel?: string;
  primaryIcon?: ReactNode;
  onPrimary?: () => void;
  primaryHref?: string;
  className?: string;
}) {
  const router = useRouter();
  const utama: PageHeadAction | null =
    primaryAction ?? (primaryLabel ? { label: primaryLabel, icon: primaryIcon, onSelect: onPrimary, href: primaryHref } : null);

  const tajuk =
    crumb && name != null ? (
      <h1 className="text-[28px] font-bold tracking-[-0.84px] text-ink-strong leading-tight">
        {/* KZ-V4-1: laluan 14px di atas, nama kelas 28px tebal #1f2b3a. */}
        <span className="block text-[14px] font-medium tracking-normal text-ink-muted">
          {crumb} /
        </span>
        <span className="block truncate">{name}</span>
      </h1>
    ) : (
      <h1 className="text-[28px] font-bold tracking-[-0.84px] text-ink-strong leading-tight">{title}</h1>
    );

  return (
    <div className={`pb-7 flex flex-wrap items-start justify-between gap-4 ${className}`.trim()}>
      <div className="min-w-0">
        {tajuk}
        {description != null && <p className="text-[14px] text-ink-faint mt-1">{description}</p>}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {/* Desktop: semua tindakan sebagai butang penuh. */}
        <div className="hidden sm:flex items-center gap-2">
          {secondaryActions.map((a, i) => (
            <Button key={i} variant="outline" onClick={a.onSelect} href={a.href}>
              {a.icon}
              {a.label}
            </Button>
          ))}
          {actions}
          {utama && (
            <Button onClick={utama.onSelect} href={utama.href}>
              {utama.icon}
              {utama.label}
            </Button>
          )}
        </div>

        {/* Telefon (KZ-V4-13B): butang utama berlabel; satu tindakan sekunder
            sebagai butang garis; dua atau lebih dalam menu "..." dibuka ke kanan. */}
        <div className="sm:hidden flex flex-wrap items-center gap-2">
          {utama && (
            <Button size="lg" onClick={utama.onSelect} href={utama.href}>
              {utama.icon}
              {utama.label}
            </Button>
          )}
          {secondaryActions.length === 1 && (
            <Button
              variant="outline"
              size="lg"
              onClick={secondaryActions[0].onSelect}
              href={secondaryActions[0].href}
            >
              {secondaryActions[0].icon}
              {secondaryActions[0].label}
            </Button>
          )}
          {secondaryActions.length > 1 && (
            <Dropdown
              align="left"
              items={secondaryActions.map((a) => ({
                label: a.label,
                icon: a.icon,
                onSelect:
                  a.onSelect ??
                  (a.href ? () => router.push(a.href as string) : () => {}),
              }))}
              label="More actions"
              trigger={({ open, toggle }) => (
                <button
                  type="button"
                  onClick={toggle}
                  aria-haspopup="menu"
                  aria-expanded={open}
                  aria-label="More actions"
                  className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-hairline bg-white text-ink-muted hover:bg-canvas transition"
                >
                  <MoreHorizontal className="h-5 w-5" />
                </button>
              )}
            />
          )}
        </div>
      </div>
    </div>
  );
}
