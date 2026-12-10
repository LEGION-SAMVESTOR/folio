"use client";
import { useEffect, useState } from "react";

export function useIsDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const read = () => setDark(document.documentElement.classList.contains("dark"));
    read();
    const mq = matchMedia("(prefers-color-scheme: dark)");
    window.addEventListener("folio-theme", read);
    mq.addEventListener("change", read);
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => { window.removeEventListener("folio-theme", read); mq.removeEventListener("change", read); obs.disconnect(); };
  }, []);
  return dark;
}
