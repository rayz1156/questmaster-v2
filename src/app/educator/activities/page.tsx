"use client";

/**
 * Activities. Satu halaman, dua konteks.
 *
 * Tanpa classId ia ialah Library: grid kad projek merentas semua kelas,
 * dengan tab Activities dan Quizzes. Dengan classId ia ialah tab Activities
 * di dalam kelas: senarai lapang tanpa lencana kelas berulang, kerana nama
 * kelas sudah ada pada tajuk.
 *
 * KZ-022: rupa v3 (PageHead, Tabs, ProjectCard, EmptyState); logik data,
 * pengendali klik dan laluan tidak berubah daripada versi jadual.
 * KZ-V4-6: cabang dalam kelas memaparkan jadual v4 (JadualAktivitiV4)
 * dengan cip penapis status; cabang Library tidak berubah.
 */

import { useEffect, useMemo, useState, Suspense } from 'react';
import { useSearchParams } from "next/navigation";
import { Search, Plus, FileText, Link as LinkIcon, Trash2, ListChecks, ClipboardList, LayoutGrid, List } from "lucide-react";
import { useSession } from '@/lib/session';
import Shell from '@/components/Shell';
import ClassShell from '@/components/ClassShell';
import { EDU_TABS } from '@/lib/eduTabs';
import { listMyHunts, deleteHunt, listMyClasses, type Hunt, type Klass } from '@/lib/data';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  ProjectCard,
  ProjectGrid,
  PageHead,
  Select,
  Tabs,
} from "@/components/ui";
import JadualAktivitiV4, { LencanaStatus, sisaHari, susunAktiviti, kiraStatus } from "@/components/educator/JadualAktivitiV4";
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import { terjemahBilangan } from '@/lib/i18n';

/** Cip penapis status dalam kelas (KZ-V4-6). */
type CipStatus = "all" | "active" | "draft" | "archived";

function PageInner() {
  const { user } = useSession('educator');
  const confirm = useConfirm();
  const { t, bahasa } = useBahasa();
  const sp = useSearchParams();
  const classFilterFromUrl = sp.get('classId') || "";

  const [hunts, setHunts] = useState<Hunt[]>([]);
  const [classMap, setClassMap] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [classFilter, setClassFilter] = useState<string>(classFilterFromUrl);
  const [q, setQ] = useState("");
  const [onlyActive, setOnlyActive] = useState(false);

  async function refresh() {
    setHunts(await listMyHunts());
    listMyClasses()
      .then((cls: Klass[]) => {
        const m: Record<string, string> = {};
        cls.forEach((k) => { m[k.id] = k.name; });
        setClassMap(m);
      })
      .catch(() => {});
  }
  useEffect(() => {
    if (!user) return;
    (async () => { setBusy(true); try { await refresh(); } finally { setBusy(false); } })();
  }, [user]);
  useEffect(() => { setClassFilter(classFilterFromUrl); }, [classFilterFromUrl]);

  async function onDelete(id: string) {
    if (!(await confirm({ title: t('educator.activities.deleteConfirm'), tone: 'danger' }))) return;
    await deleteHunt(id);
    await refresh();
  }

  const shown = useMemo(() => {
    let arr = classFilter ? hunts.filter((h) => h.class_id === classFilter) : hunts;
    const needle = q.trim().toLowerCase();
    if (needle) arr = arr.filter((h) => String(h.title || "").toLowerCase().includes(needle));
    if (onlyActive) arr = arr.filter((h) => String(h.status || "").toLowerCase() === "active");
    return arr;
  }, [hunts, classFilter, q, onlyActive]);

  /* ----- KZ-V4-6: terbitan untuk jadual dalam kelas sahaja ----- */
  // Cip status; hanya dipakai cabang kelas. Cabang Library kekal guna onlyActive.
  const [statusChip, setStatusChip] = useState<CipStatus>("all");
  // Togol paparan dalam kelas: senarai (jadual v4, lalai) atau grid kad; diingati per pelayar.
  const [paparan, setPaparan] = useState<"grid" | "senarai">("senarai");
  useEffect(() => {
    try { const v = window.localStorage.getItem("kz_aktiviti_paparan"); if (v === "grid" || v === "senarai") setPaparan(v); } catch {}
  }, []);
  const tukarPaparan = (v: "grid" | "senarai") => {
    setPaparan(v);
    try { window.localStorage.setItem("kz_aktiviti_paparan", v); } catch {}
  };
  // Semua aktiviti kelas semasa (sebelum cip dan carian): asas kiraan cip.
  const aktivitiKelas = useMemo(
    () => (classFilter ? hunts.filter((h) => h.class_id === classFilter) : hunts),
    [hunts, classFilter]
  );
  const kiraCip = useMemo(() => kiraStatus(aktivitiKelas), [aktivitiKelas]);
  // Senarai jadual: cip status, kemudian carian, kemudian susunan lalai v4.
  const senaraiKelas = useMemo(() => {
    let arr = aktivitiKelas;
    if (statusChip !== "all") arr = arr.filter((h) => String(h.status || "draft").toLowerCase() === statusChip);
    const needle = q.trim().toLowerCase();
    if (needle) arr = arr.filter((h) => String(h.title || "").toLowerCase().includes(needle));
    return susunAktiviti(arr);
  }, [aktivitiKelas, statusChip, q]);

  const menuFor = (h: Hunt) => [
    { label: t("educator.activities.manage"), icon: <FileText className="w-4 h-4" />, onSelect: () => { window.location.href = `/educator/activities/${h.id}`; } },
    { label: t("educator.activities.viewSubmissions"), icon: <ClipboardList className="w-4 h-4" />, onSelect: () => { window.location.href = `/educator/activities/${h.id}/submissions`; } },
    ...(h.submission_link
      ? [{ label: t("educator.activities.openSubmissionLink"), icon: <LinkIcon className="w-4 h-4" />, onSelect: () => window.open(h.submission_link as string, "_blank", "noopener") }]
      : []),
    { label: t("educator.activities.deleteMenu"), icon: <Trash2 className="w-4 h-4" />, danger: true, onSelect: () => onDelete(h.id) },
  ];

  /** Kad projek satu aktiviti; lencana mata dan status data sebenar. */
  const kad = (h: Hunt) => (
    <ProjectCard
      title={h.title}
      subtitle={h.class_id && classMap[h.class_id] ? classMap[h.class_id] : undefined}
      description={h.description || undefined}
      badges={
        <>
          <Badge variant="dim" warna="purple">{t("participant.ptsBadge", { n: h.points ?? 0 })}</Badge>
          <LencanaStatus status={h.status} t={t} />
        </>
      }
      daysLeft={sisaHari(h.end_at)}
      menuItems={menuFor(h)}
      menuLabel={t("ui.activityActions")}
      href={`/educator/activities/${h.id}`}
    />
  );

  /* ---------- Di dalam kelas: jadual v4 (KZ-V4-6) ---------- */
  if (classFilter) {
    // Cip penapis: Semua/Aktif/Draf kekal walaupun kosong; Diarkib disorok bila 0.
    const cip: { nilai: CipStatus; label: string; bilangan: number }[] = [
      { nilai: "all", label: t("educator.activities.chipAll"), bilangan: kiraCip.all },
      { nilai: "active", label: t("educator.activities.chipActive"), bilangan: kiraCip.active },
      { nilai: "draft", label: t("educator.activities.chipDraft"), bilangan: kiraCip.draft },
      { nilai: "archived", label: t("educator.activities.chipArchived"), bilangan: kiraCip.archived },
    ];
    return (
      <Shell tabs={EDU_TABS}>
        <ClassShell classId={classFilter} current="activities">
          <div className="flex items-end justify-between gap-4 flex-wrap mb-5">
            <div>
              <h2 className="text-[24px] font-bold text-[#1f2b3a]">{t("educator.activities.sectionTitle")}</h2>
              <p className="text-[15px] text-[#526484] mt-0.5">
                {terjemahBilangan(bahasa, "educator.activities.countOne", "educator.activities.countOther", senaraiKelas.length, { n: senaraiKelas.length })}
              </p>
            </div>
            {/* Laluan /new sudah menerima ?classId= (new/page.tsx membaca sp.get("classId")). */}
            <Button href={`/educator/activities/new?classId=${classFilter}`}><Plus className="w-4 h-4" /> {t("educator.activities.createButton")}</Button>
          </div>

          {/* Segmen cip status v4 + medan carian yang sentiasa dipaparkan. */}
          <div className="flex items-center gap-3 mb-4 flex-wrap">
            <div className="inline-flex bg-white border border-[#dbdfea] rounded-[10px] p-1" role="group" aria-label={t("educator.activities.filterStatusAria")}>
              {cip.filter((c) => c.nilai !== "archived" || c.bilangan > 0).map((c) => (
                <button
                  key={c.nilai}
                  type="button"
                  onClick={() => setStatusChip(c.nilai)}
                  aria-pressed={statusChip === c.nilai}
                  className={`px-3.5 py-1.5 rounded-[7px] text-sm font-medium transition ${
                    statusChip === c.nilai ? "bg-[#f2ecff] text-[#5a2bd6]" : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {c.label} ({c.bilangan})
                </button>
              ))}
            </div>
            <div className="flex-1 min-w-[200px] max-w-sm">
              <Input
                placeholder={t("educator.activities.searchPlaceholder")}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                ikonKiri={<Search className="w-4 h-4" />}
                aria-label={t("educator.activities.searchAria")}
              />
            </div>
            <div className="ml-auto inline-flex bg-white border border-[#dbdfea] rounded-[10px] p-1" role="group" aria-label={t("educator.classes.viewToggle")}>
              {([["grid", LayoutGrid, "educator.classes.viewGrid"], ["senarai", List, "educator.classes.viewList"]] as const).map(([v, Ikon, kunci]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => tukarPaparan(v)}
                  aria-pressed={paparan === v}
                  title={t(kunci)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] text-sm font-medium transition ${
                    paparan === v ? "bg-[#f2ecff] text-[#5a2bd6]" : "text-ink-muted hover:text-ink"
                  }`}
                >
                  <Ikon className="w-4 h-4" />
                  <span className="hidden sm:inline">{t(kunci)}</span>
                </button>
              ))}
            </div>
          </div>

          {busy && <p className="text-sm text-ink-muted">{t("common.loading")}</p>}

          {!busy && aktivitiKelas.length === 0 ? (
            <EmptyState
              icon={<ListChecks className="w-6 h-6" />}
              title={t("educator.activities.emptyTitle")}
              text={t("educator.activities.emptyText")}
              actionLabel={t("educator.activities.emptyAction")}
              href="/educator/activities/new"
            />
          ) : (
            <>
              {/* Petua papan kedudukan: hanya bila ada sekurang-kurangnya satu aktiviti. */}
              {!busy && aktivitiKelas.length > 0 && (
                <div className="bg-violet-50 border border-violet-200 rounded-[10px] p-4 text-[14px] text-ink-muted mb-4">
                  {t("educator.activities.leaderboardCallout")}
                </div>
              )}
              {!busy && senaraiKelas.length > 0 && (paparan === "senarai"
                ? <JadualAktivitiV4 hunts={senaraiKelas} menuFor={menuFor} />
                : <ProjectGrid>{senaraiKelas.map((h) => kad(h))}</ProjectGrid>
              )}
              {!busy && senaraiKelas.length === 0 && (
                <p className="text-sm text-ink-muted py-8 text-center">{t("educator.activities.noMatch")}</p>
              )}
              {!busy && senaraiKelas.length > 0 && (
                <p className="text-xs text-ink-faint mt-4">{t("educator.activities.openHint")}</p>
              )}
            </>
          )}
        </ClassShell>
      </Shell>
    );
  }

  /* ---------- Library ---------- */
  return (
    <Shell tabs={EDU_TABS}>
      <PageHead
        title={t("educator.activities.libraryTitle")}
        description={t("educator.activities.libraryDesc")}
        primaryAction={{ label: t("educator.activities.createButton"), icon: <Plus className="w-4 h-4" />, href: "/educator/activities/new" }}
      />

      <Tabs
        items={[
          { label: t("educator.activities.tabActivities"), href: "/educator/activities" },
          { label: t("educator.activities.tabQuizzes"), href: "/educator/live" },
        ]}
        className="mb-5"
      />

      <div className="flex items-center gap-3 flex-wrap mb-5">
        <div className="flex-1 min-w-[220px] max-w-sm">
          <Input
            placeholder={t("educator.activities.searchAria")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            ikonKiri={<Search className="w-4 h-4" />}
            aria-label={t("educator.activities.searchAria")}
          />
        </div>
        <Select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} aria-label={t("participant.filterByClassAria")} className="w-auto">
          <option value="">{t("participant.allClasses")}</option>
          {Object.entries(classMap).map(([id, name]) => (<option key={id} value={id}>{name}</option>))}
        </Select>
        <Select value={onlyActive ? "active" : "all"} onChange={(e) => setOnlyActive(e.target.value === "active")} aria-label={t("educator.activities.filterStatusAria")} className="w-auto">
          <option value="all">{t("educator.activities.allStatuses")}</option>
          <option value="active">{t("participant.statusActive")}</option>
        </Select>
      </div>

      {busy && <p className="text-sm text-ink-muted">{t("common.loading")}</p>}

      {!busy && shown.length === 0 ? (
        <EmptyState
          icon={<ListChecks className="w-6 h-6" />}
          title={t("educator.activities.emptyLibraryTitle")}
          text={t("educator.activities.emptyLibraryText")}
          actionLabel={t("educator.activities.emptyAction")}
          href="/educator/activities/new"
        />
      ) : !busy && (
        <>
          <ProjectGrid>
            {shown.map((h) => kad(h))}
          </ProjectGrid>
          <p className="text-xs text-ink-faint mt-4">
            {terjemahBilangan(bahasa, "educator.activities.shownOne", "educator.activities.shownOther", hunts.length, {
              papar: shown.length,
              jumlah: hunts.length,
            })} {t("educator.activities.openHint")}
          </p>
        </>
      )}
    </Shell>
  );
}

export default function Page() {
  const { t } = useBahasa();
  return <Suspense fallback={<p className="p-6 text-sm text-ink-muted">{t("common.loading")}</p>}><PageInner /></Suspense>;
}
