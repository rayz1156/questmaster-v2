"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function RegisterSW() {
  const transkrip = usePathname()?.startsWith("/transkrip/");
  useEffect(() => {
    if (transkrip || typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") return;

    const onLoad = () => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch((err) => {
          // eslint-disable-next-line no-console
          console.warn("SW registration failed", err);
        });
    };
    if (document.readyState === "complete") onLoad();
    else window.addEventListener("load", onLoad, { once: true });
    return () => window.removeEventListener("load", onLoad);
  }, [transkrip]);
  return null;
}
