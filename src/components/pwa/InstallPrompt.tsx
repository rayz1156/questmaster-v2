"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const DISMISS_KEY = "cendekia_pwa_install_dismissed_at";
const DISMISS_COOLDOWN_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function isMobile() {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}
function isIOS() {
  if (typeof navigator === "undefined") return false;
  return /iPhone|iPad|iPod/i.test(navigator.userAgent) && !(window as any).MSStream;
}
function isStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as any).standalone === true
  );
}
function recentlyDismissed() {
  try {
    const v = localStorage.getItem(DISMISS_KEY);
    if (!v) return false;
    return Date.now() - Number(v) < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

export default function InstallPrompt() {
  const transkrip = usePathname()?.startsWith("/transkrip/");
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [show, setShow] = useState(false);
  const [showIOSHint, setShowIOSHint] = useState(false);

  useEffect(() => {
    if (transkrip || !isMobile() || isStandalone() || recentlyDismissed()) return;

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setShow(true);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    if (isIOS()) {
      // iOS Safari has no beforeinstallprompt; show our own hint after a small delay.
      const t = setTimeout(() => setShowIOSHint(true), 1500);
      return () => {
        clearTimeout(t);
        window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      };
    }

    const onInstalled = () => {
      setShow(false);
      setShowIOSHint(false);
    };
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [transkrip]);

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
    setShow(false);
    setShowIOSHint(false);
  };

  const install = async () => {
    if (!deferred) return;
    try {
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      if (outcome === "accepted") {
        setShow(false);
      } else {
        dismiss();
      }
    } finally {
      setDeferred(null);
    }
  };

  if (transkrip || (!show && !showIOSHint)) return null;

  return (
    <div
      role="dialog"
      aria-label="Install Kuizen"
      className="fixed inset-x-3 bottom-3 z-[1000] rounded-[14px] bg-white shadow-2xl ring-1 ring-purple-200 p-4 flex items-start gap-3 sm:hidden"
    >
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-purple-500 to-purple-700 text-white text-xl font-bold">
        C
      </div>
      <div className="flex-1 min-w-0">
        <div className="font-semibold text-ink-strong">Install Kuizen</div>
        {deferred ? (
          <p className="text-sm text-ink-muted mt-0.5">
            Add to your home screen for a faster, fullscreen experience.
          </p>
        ) : (
          <p className="text-sm text-ink-muted mt-0.5">
            Tap the Share icon, then choose <strong>Add to Home Screen</strong>.
          </p>
        )}
        <div className="mt-2 flex gap-2">
          {deferred && (
            <button
              onClick={install}
              className="rounded-lg bg-purple-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-purple-700"
            >
              Install
            </button>
          )}
          <button
            onClick={dismiss}
            className="rounded-lg px-3 py-1.5 text-sm font-medium text-ink-muted hover:bg-canvas"
          >
            Not now
          </button>
        </div>
      </div>
      <button
        onClick={dismiss}
        aria-label="Dismiss"
        className="text-ink-faint hover:text-ink-muted -mt-1 -mr-1 p-1"
      >
        ✕
      </button>
    </div>
  );
}
