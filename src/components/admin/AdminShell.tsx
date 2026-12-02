'use client';

// AdminShell.tsx
// Shell ruang kerja admin (V2-011b). Admin datang untuk tiga perkara: tahu
// apa yang perlu perhatian, cari seseorang dengan pantas, dan bertindak
// dengan selamat. Bar sisi 248px senyap (KZ-V4-1), bar atas 64px dengan
// breadcrumb, carian dan menu akaun; pada skrin kecil bar sisi menjadi laci.
//
// Kawalan akses di sini hanyalah UX: data sebenar tetap dilindungi RLS
// dan RPC di pelayan. Profil bukan admin/superadmin atau digantung
// dihantar ke '/' dan kandungan tidak dirender.

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  GraduationCap,
  HelpCircle,
  ChevronRight,
  ChevronDown,
  Menu as MenuIcon,
  X,
  Search,
  LogOut,
  User as UserIcon,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useBarSisiKecil } from '@/lib/barSisi';
import { getSession, clearSession } from '@/lib/session';
import { LogoMark } from '@/components/Logo';
import { initials } from '@/components/admin/ui';
import { adminTabs } from '@/lib/adminTabs';
import { useBahasa } from '@/lib/i18n/BahasaProvider';
import PemilihBahasa from '@/components/PemilihBahasa';
import type { Profile, User } from '@/lib/types';
import { getMyProfile, adminListAllSubmissions } from '@/lib/data';
import { supabase } from '@/lib/supabaseClient';

export interface CrumbAdmin {
  label: string;
  href?: string;
}

/** Satu item nav admin yang sudah diterjemah mengikut bahasa semasa (KZ-040). */
type TabAdminDiterjemah = (typeof adminTabs)[number] & { group?: string };

/**
 * Bar sisi admin (KZ-021): item daripada `adminTabs` (@/lib/adminTabs),
 * dikumpulkan mengikut medan `group` mengikut KZ-DS-v3 bahagian 3
 * (Overview / Management / Security / System). `lencana` merujuk kiraan
 * yang dimuat sekali dan dipaparkan sebagai gelembung ungu.
 *
 * KZ-040: label dan kumpulan diterjemah dalam AdminShell melalui `kunci` /
 * `kunciGroup` pada setiap item; `label`/`group` English pada pemalar
 * kekal sebagai fallback.
 */

export default function AdminShell({
  title,
  crumbs,
  actions,
  children,
}: {
  title?: string;
  crumbs?: CrumbAdmin[];
  actions?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { t: tr } = useBahasa();
  // KZ-040: nav admin diterjemah mengikut bahasa semasa (kunci/kunciGroup).
  const NAV: TabAdminDiterjemah[] = adminTabs.map((x) => ({
    ...x,
    label: tr(x.kunci),
    group: x.kunciGroup ? tr(x.kunciGroup) : undefined,
  }));
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [laciOpen, setLaciOpen] = useState(false);
  // Bar sisi desktop boleh dikecilkan kepada lajur ikon (seperti ChatGPT/Claude).
  const [kecil, togolKecil] = useBarSisiKecil();
  const [lencana, setLencana] = useState<{ moderasi: number | null; maklumbalas: number | null }>({
    moderasi: null,
    maklumbalas: null,
  });
  const menuRef = useRef<HTMLDivElement | null>(null);
  const carianRef = useRef<HTMLInputElement | null>(null);
  const [carian, setCarian] = useState('');

  // ===== Sesi, mengikut corak Shell.tsx =====
  useEffect(() => {
    let cancelled = false;
    let resolved = false;
    const apply = (u: User | null) => {
      if (cancelled) return;
      resolved = true;
      if (!u) {
        router.replace('/login');
        return;
      }
      setUser(u);
      getMyProfile().then((p) => {
        if (!cancelled) setProfile(p);
      });
    };
    const initial = getSession();
    if (initial) apply(initial);
    else {
      import('@/lib/supabase')
        .then(({ supabase }) => supabase.auth.getUser())
        .then(() => {
          if (!resolved) apply(getSession());
        })
        .catch(() => {
          if (!resolved) apply(null);
        });
      setTimeout(() => {
        if (!resolved) apply(getSession());
      }, 1500);
    }
    const onAuth = () => apply(getSession());
    window.addEventListener('qm-auth', onAuth);
    return () => {
      cancelled = true;
      window.removeEventListener('qm-auth', onAuth);
    };
  }, [router]);

  // ===== Kawalan akses: bukan admin aktif -> '/' =====
  const dibenarkan =
    !!user &&
    !!profile &&
    (profile.role === 'admin' || profile.role === 'superadmin') &&
    !profile.suspended;

  useEffect(() => {
    if (!user || !profile) return;
    if (!dibenarkan) router.replace('/');
  }, [user, profile, dibenarkan, router]);

  // ===== Lencana kiraan, dimuat sekali sahaja =====
  useEffect(() => {
    if (!dibenarkan) return;
    let cancelled = false;
    (async () => {
      // Moderasi: submission pending, tidak termasuk jawapan benih SEED::.
      try {
        const subs = await adminListAllSubmissions();
        if (!cancelled) {
          const n = subs.filter(
            (s) => s.status === 'pending' && !(typeof s.answer === 'string' && s.answer.startsWith('SEED::')),
          ).length;
          setLencana((l) => ({ ...l, moderasi: n }));
        }
      } catch {
        // gagal memuat: tiada lencana, jangan halang render
      }
      // Maklum balas: status sebenar ialah open/in_review/resolved/closed;
      // yang "baharu/terbuka" ialah open.
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const res = await fetch('/api/admin/feedback', {
          headers: { Authorization: `Bearer ${session?.access_token ?? ''}` },
        });
        if (res.ok) {
          const out = (await res.json()) as { items?: { status?: string }[] };
          const n = (out.items || []).filter((x) => x.status === 'open').length;
          if (!cancelled) setLencana((l) => ({ ...l, maklumbalas: n }));
        }
      } catch {
        // gagal memuat: tiada lencana
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dibenarkan]);

  // ===== Menu avatar: tutup pada klik luar dan Escape =====
  useEffect(() => {
    if (!menuOpen) return;
    const onAway = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onAway);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onAway);
      document.removeEventListener('keydown', onEsc);
    };
  }, [menuOpen]);

  // Tutup menu dan laci setiap kali laluan berubah.
  useEffect(() => {
    setMenuOpen(false);
    setLaciOpen(false);
  }, [pathname]);

  // ===== Kekunci '/' memfokuskan kotak carian =====
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/') return;
      const sasaran = e.target as HTMLElement | null;
      if (sasaran && (sasaran.tagName === 'INPUT' || sasaran.tagName === 'TEXTAREA' || sasaran.tagName === 'SELECT' || sasaran.isContentEditable)) return;
      e.preventDefault();
      carianRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const hantarCarian = (e: React.FormEvent) => {
    e.preventDefault();
    const q = carian.trim();
    router.push(q ? `/admin/users?q=${encodeURIComponent(q)}` : '/admin/users');
  };

  const onLogout = () => {
    clearSession();
    router.replace('/login');
  };

  const aktif = (href: string) => pathname === href || !!pathname?.startsWith(href + '/');

  // ===== Kandungan bar sisi, dikongsi desktop dan laci =====
  // Kumpulan mengikut medan `group` adminTabs (KZ-021): tajuk kumpulan v4
  // 12px 700 uppercase ls 0.8px, padding 24px. Item menu 15px dengan
  // ikon 18px, padding 11px 12px, sudut 8px; aktif latar kz-menu-active
  // (#f2ecff) teks kz-menu-active-text (#5a2bd6), selari dengan Shell.tsx
  // (KZ-V4-1).
  const blok: { label?: string; items: typeof NAV }[] = [];
  for (const t of NAV) {
    const label = (t as { group?: string }).group;
    const last = blok[blok.length - 1];
    if (last && last.label === label) last.items.push(t);
    else blok.push({ label, items: [t] });
  }

  const binaIsi = (padat: boolean) => (
    <nav aria-label={tr('nav.adminNav')} className={`flex flex-col gap-0.5 ${padat ? 'px-2 pt-2' : 'px-3'} pb-6`}>
      {blok.map((k, i) => (
        <div key={k.label ?? `blok-${i}`}>
          {k.label && !padat && (
            <div className="px-6 pt-6 pb-2 text-[12px] font-bold uppercase tracking-[0.8px] text-ink-faint">
              {k.label}
            </div>
          )}
          {k.label && padat && i > 0 && <div className="mx-3 my-2 h-px bg-hairline" />}
          {k.items.map((t) => {
            const n = t.lencana ? lencana[t.lencana] : null;
            const ada = typeof n === 'number' && n > 0;
            const on = aktif(t.href);
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={on ? 'page' : undefined}
                aria-label={padat ? t.label : undefined}
                title={padat ? t.label : undefined}
                className={`relative flex items-center rounded-lg transition ${
                  padat
                    ? `mx-auto h-11 w-11 justify-center ${
                        on ? 'bg-kz-menu-active text-kz-menu-active-text' : 'text-ink-faint hover:bg-canvas hover:text-ink'
                      }`
                    : `gap-2.5 px-3 py-[11px] text-[15px] ${
                        on ? 'bg-kz-menu-active font-bold text-kz-menu-active-text' : 'font-medium text-ink hover:bg-canvas'
                      }`
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center ${on ? 'text-kz-menu-active-text' : 'text-ink-faint'}`}
                >
                  {t.icon}
                </span>
                {!padat && <span className="truncate">{t.label}</span>}
                {ada && !padat && (
                  <span className="ml-auto shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-purple text-white text-[10px] font-semibold flex items-center justify-center">
                    {(n as number) > 99 ? '99+' : n}
                  </span>
                )}
                {ada && padat && (
                  <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-brand-purple" aria-hidden="true" />
                )}
              </Link>
            );
          })}
        </div>
      ))}
      <div className="mx-3 my-2 h-px bg-hairline" />
      <Link
        href="/help"
        aria-label={padat ? tr('nav.help') : undefined}
        title={padat ? tr('nav.help') : undefined}
        className={`flex items-center rounded-lg transition ${
          padat
            ? `mx-auto h-11 w-11 justify-center ${
                aktif('/help') ? 'bg-kz-menu-active text-kz-menu-active-text' : 'text-ink-faint hover:bg-canvas hover:text-ink'
              }`
            : `gap-2.5 px-3 py-[11px] text-[15px] ${
                aktif('/help') ? 'bg-kz-menu-active font-bold text-kz-menu-active-text' : 'font-medium text-ink hover:bg-canvas'
              }`
        }`}
      >
        <span
          aria-hidden="true"
          className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center ${aktif('/help') ? 'text-kz-menu-active-text' : 'text-ink-faint'}`}
        >
          <HelpCircle className="w-[18px] h-[18px]" />
        </span>
        {!padat && <span>{tr('nav.help')}</span>}
      </Link>
    </nav>
  );

  // ===== Rangka semasa memuat / tiada kebenaran =====
  // (Rupa mengikut Shell v4: bar sisi 248px, kepala putih.)
  if (!dibenarkan) {
    return (
      <div className="min-h-screen bg-canvas flex">
        <div className="hidden xl:block w-[248px] shrink-0 bg-white shadow-bar p-4">
          <div className="h-7 w-32 bg-[#F4F4F6] rounded-lg animate-pulse mb-8" />
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} className="h-11 bg-[#F4F4F6] rounded-[10px] animate-pulse mb-2" />
          ))}
        </div>
        <div className="flex-1">
          <div className="h-[65px] bg-white shadow-bar px-6 flex items-center gap-4">
            <div className="h-9 w-48 bg-[#F4F4F6] rounded-[10px] animate-pulse" />
          </div>
          <div className="max-w-shell px-6 py-6">
            <div className="h-8 w-40 bg-[#F4F4F6] rounded-lg animate-pulse mb-6" />
            <div className="h-48 bg-[#F4F4F6] rounded-[14px] animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  const tanda = initials(profile?.display_name || user.display_name);

  return (
    <div className="min-h-screen bg-canvas flex">
      {/* ===== Bar sisi desktop (>= 1200px): penuh 248px atau lajur ikon 72px ===== */}
      <aside
        className={`hidden xl:flex flex-col ${kecil ? 'w-[72px]' : 'w-[248px]'} shrink-0 bg-white shadow-bar sticky top-0 h-screen transition-[width] duration-200`}
      >
        <div className={`flex h-[65px] shrink-0 items-center gap-2.5 ${kecil ? 'justify-center px-2' : 'px-6'}`}>
          {!kecil && (
            <span className="inline-flex items-center gap-2.5">
              <LogoMark size={28} />
              <span className="text-[20px] font-bold tracking-tight text-ink">Kuizen</span>
            </span>
          )}
          <button
            type="button"
            onClick={togolKecil}
            aria-label={kecil ? tr('nav.expandSidebar') : tr('nav.collapseSidebar')}
            aria-expanded={!kecil}
            title={kecil ? tr('nav.expandSidebar') : tr('nav.collapseSidebar')}
            className={`${kecil ? '' : 'ml-auto'} flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-ink-faint transition hover:bg-canvas hover:text-ink`}
          >
            {kecil ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </button>
        </div>
        {!kecil && (
          <div className="px-6 pt-5 pb-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
              {tr('nav.adminWorkspace')}
            </span>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">{binaIsi(kecil)}</div>
      </aside>

      {/* ===== Laci bar sisi pada skrin kecil ===== */}
      {laciOpen && (
        <div className="xl:hidden fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={tr('nav.dialogMenu')}>
          <div className="absolute inset-0 bg-black/50" onClick={() => setLaciOpen(false)} aria-hidden="true" />
          <aside className="absolute left-0 top-0 bottom-0 w-[248px] max-w-[85vw] bg-white shadow-raised flex flex-col">
            <div className="px-6 h-[65px] flex items-center justify-between shrink-0">
              <span className="inline-flex items-center gap-2.5">
                <LogoMark size={28} />
                <span className="text-[20px] font-bold tracking-tight text-ink">Kuizen</span>
              </span>
              <button type="button" onClick={() => setLaciOpen(false)} aria-label={tr('nav.closeMenu')}>
                <X className="w-5 h-5 text-ink-muted" />
              </button>
            </div>
            <div className="px-6 pt-5 pb-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
                {tr('nav.adminWorkspace')}
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">{binaIsi(false)}</div>
          </aside>
        </div>
      )}

      {/* ===== Bahagian utama ===== */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Bar atas 65px (rupa Shell v3) */}
        <header className="sticky top-0 z-40 h-[65px] shrink-0 bg-white shadow-bar">
          <div className="flex h-full items-center gap-3 px-[22px]">
            <button
              type="button"
              onClick={() => setLaciOpen(true)}
              aria-label={tr('nav.openMenu')}
              className="xl:hidden shrink-0 flex h-9 w-9 items-center justify-center rounded-md text-ink-muted hover:text-ink"
            >
              <MenuIcon className="w-5 h-5" />
            </button>

            {/* Breadcrumb */}
            {crumbs && crumbs.length > 0 && (
              <nav className="min-w-0 flex items-center gap-1.5 text-sm overflow-hidden">
                {crumbs.map((c, i) => (
                  <span key={`${c.label}-${i}`} className="flex items-center gap-1.5 min-w-0">
                    {i > 0 && <ChevronRight className="w-4 h-4 text-ink-faint shrink-0" />}
                    {c.href ? (
                      <Link href={c.href} className="truncate text-ink-muted hover:text-ink transition">
                        {c.label}
                      </Link>
                    ) : (
                      <span className="truncate text-ink font-medium">{c.label}</span>
                    )}
                  </span>
                ))}
              </nav>
            )}

            <div className="flex-1" />

            {/* Carian segerak */}
            <form onSubmit={hantarCarian} className="hidden sm:block relative w-48 lg:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-faint pointer-events-none" />
              <input
                ref={carianRef}
                value={carian}
                onChange={(e) => setCarian(e.target.value)}
                placeholder={tr('nav.search')}
                aria-label={tr('nav.search')}
                className="w-full h-9 pl-9 pr-3 rounded-[10px] bg-[#F4F4F6] border border-transparent text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:bg-white focus:border-brand-purple/40"
              />
            </form>

            {/* Pemilih bahasa (KZ-040): di bar atas, berdekatan carian. */}
            <PemilihBahasa className="shrink-0" />

            {/* Menu akaun */}
            <div className="relative shrink-0" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="flex items-center gap-1.5 rounded-md px-1.5 py-1 transition hover:bg-canvas"
              >
                <span className="w-9 h-9 rounded-full bg-brand-purple text-white text-[13px] font-semibold flex items-center justify-center">
                  {tanda}
                </span>
                <ChevronDown className="w-4 h-4 text-ink-faint" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 bg-white rounded-lg border border-hairline shadow-raised py-1.5 z-50"
                >
                  <div className="px-3.5 py-2.5">
                    <div className="text-sm font-semibold text-ink truncate">
                      {profile?.display_name || user.display_name}
                    </div>
                    <div className="text-xs text-ink-faint capitalize truncate">{user.role}</div>
                  </div>
                  <div className="h-px bg-hairline my-1" />
                  <Link
                    href="/educator/profile"
                    className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-ink hover:bg-canvas transition"
                  >
                    <UserIcon className="w-4 h-4 text-ink-faint" /> {tr('nav.accountSettings')}
                  </Link>
                  <Link
                    href="/educator/classes"
                    className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-ink hover:bg-canvas transition"
                  >
                    <GraduationCap className="w-4 h-4 text-ink-faint" /> {tr('nav.backToEducatorView')}
                  </Link>
                  <div className="h-px bg-hairline my-1" />
                  <button
                    type="button"
                    onClick={onLogout}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-sm text-ink hover:bg-canvas transition"
                  >
                    <LogOut className="w-4 h-4 text-ink-faint" /> {tr('nav.signOut')}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Kandungan */}
        <main className="flex-1 w-full min-w-0">
          <div className="mx-auto max-w-shell px-4 sm:px-[22px] py-8">
            {title && (
              <div className="flex items-start justify-between gap-4 mb-6">
                <h1 className="text-2xl font-semibold text-ink">{title}</h1>
                {actions && <div className="shrink-0 flex items-center gap-2">{actions}</div>}
              </div>
            )}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
