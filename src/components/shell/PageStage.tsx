"use client";
// Wraps the page inside the shell. A new page fades and slides in; a page that takes more than a moment
// to arrive shows a placeholder in its shape.
// This is done here rather than with loading.tsx because loading.tsx swaps the old page out the instant a
// link is clicked, which would add a blank flash to every fast page. Here the old page stays put until the
// wait is actually noticeable.
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { slideIn } from "@/lib/motion";

/** Dispatched by a link that was clicked but handled in place (a task opening in the side panel). */
export const NAV_CANCEL = "folio-nav-cancel";
const WAIT = 280;
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function PageStage({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const box = useRef<HTMLDivElement>(null);
  const last = useRef(pathname);
  const [pending, setPending] = useState<string | null>(null);

  useIsoLayoutEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    slideIn(box.current?.parentElement);
  }, [pathname]);

  useEffect(() => {
    let show = 0, giveUp = 0;
    const clear = () => { clearTimeout(show); clearTimeout(giveUp); setPending(null); };
    const click = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      // Next takes over its own links with preventDefault; anything else is a normal browser link
      if (!a || !e.defaultPrevented || a.target || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname || /^\/(api|login|password)(\/|$)/.test(url.pathname)) return;
      clearTimeout(show); clearTimeout(giveUp);
      show = window.setTimeout(() => setPending(url.pathname), WAIT);
      giveUp = window.setTimeout(clear, 20_000);
    };
    window.addEventListener("click", click);
    window.addEventListener(NAV_CANCEL, clear);
    window.addEventListener("popstate", clear);
    return () => { clear(); window.removeEventListener("click", click); window.removeEventListener(NAV_CANCEL, clear); window.removeEventListener("popstate", clear); };
  }, [pathname]); // arriving anywhere clears the wait

  return (
    <>
      <div ref={box} style={{ display: pending ? "none" : "contents" }}>{children}</div>
      {pending && <Placeholder path={pending} />}
    </>
  );
}

const Bar = ({ w, h = 12, className = "" }: { w: number | string; h?: number; className?: string }) => <i className={className} style={{ width: w, height: h, maxWidth: "100%" }} />;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

function Head({ actions = 1 }: { actions?: number }) {
  return <div className="mb-8 flex items-center gap-3"><Bar w={220} h={28} /><span className="flex-1" />{range(actions).map((i) => <Bar key={i} w={92} h={30} />)}</div>;
}
function Rows({ n }: { n: number }) {
  return (
    <div className="sk-box overflow-hidden">
      {range(n).map((i) => (
        <div key={i} className="flex items-center gap-4 border-b border-line px-4 py-3 last:border-b-0">
          <Bar w={18} h={18} className="sk-pill" /><Bar w={`${34 + ((i * 17) % 32)}%`} /><span className="flex-1" /><Bar w={96} h={18} className="sk-pill max-md:hidden" /><Bar w={22} h={22} className="sk-pill" />
        </div>
      ))}
    </div>
  );
}

function Placeholder({ path }: { path: string }) {
  const seg = path.split("/").filter(Boolean);
  return <div className="sk" role="status" aria-label="Loading">{shape(seg[0] ?? "", seg[1])}</div>;
}

function shape(top: string, sub?: string) {
  // a task, a page or an article: title, details, then writing
  if (top === "p" || (top === "tasks" && sub && sub !== "all") || (top === "kb" && sub && sub !== "import")) return (
    <div className="page-shell"><div className="mx-auto max-w-[820px] pt-6">
      <Bar w="58%" h={34} /><div className="mt-5 flex gap-3"><Bar w={92} h={20} className="sk-pill" /><Bar w={70} h={20} className="sk-pill" /></div>
      {top === "tasks" && <div className="sk-box mt-6 grid gap-4 p-5 sm:grid-cols-2">{range(6).map((i) => <Bar key={i} w={`${50 + ((i * 13) % 35)}%`} />)}</div>}
      <div className="mt-8 grid gap-3.5">{range(8).map((i) => <Bar key={i} w={`${[96, 88, 93, 60, 91, 97, 84, 42][i]}%`} h={13} />)}</div>
    </div></div>
  );
  if (top === "tasks") return (
    <div className="page-shell"><Head actions={2} /><div className="mb-5"><Bar w={300} h={30} /></div>
      <div className="flex gap-2.5 overflow-hidden">{range(4).map((c) => (
        <div key={c} className="w-[276px] shrink-0 rounded-[var(--radius-lg)] bg-subtle p-3"><Bar w={104} h={20} className="sk-pill" />
          <div className="mt-3 grid gap-2">{range([4, 3, 5, 2][c]).map((i) => <div key={i} className="sk-box grid gap-2.5 p-3"><Bar w={40} h={14} /><Bar w="86%" /><Bar w="52%" /></div>)}</div></div>
      ))}</div></div>
  );
  if (top === "checkins") return (
    <div className="page-shell"><Head actions={0} /><div className="mb-6 flex gap-3"><Bar w={240} h={30} /></div>
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div><div className="mb-3 flex"><Bar w={300} h={30} /></div><div className="sk-box grid gap-3.5 p-5">{range(13).map((i) => <Bar key={i} w={i % 5 === 0 ? 70 : `${42 + ((i * 19) % 40)}%`} />)}</div></div>
        <div className="sk-box grid content-start gap-3 p-4"><Bar w={110} h={18} /><Bar w="90%" /><Bar w="100%" h={76} /></div>
      </div></div>
  );
  if (top === "day" || top === "team" || top === "people" || top === "inbox") return (
    <div className="page-shell"><Head /><div className="grid max-w-[860px] gap-6">{range(5).map((i) => (
      <div key={i} className="flex gap-3"><Bar w={22} h={22} className="sk-pill" /><div className="sk-box grid flex-1 gap-2.5 p-4"><Bar w={150} /><Bar w="88%" /><Bar w="46%" /></div></div>
    ))}</div></div>
  );
  if (top === "settings" || top === "admin") return (
    <div className="page-shell"><Head actions={0} /><div className="grid gap-10 lg:grid-cols-[180px_minmax(0,1fr)]">
      <div className="grid content-start gap-3 max-lg:hidden">{range(7).map((i) => <Bar key={i} w={`${50 + ((i * 11) % 35)}%`} h={16} />)}</div>
      <div className="grid gap-8">{range(5).map((i) => <div key={i} className="grid gap-3 md:grid-cols-[200px_1fr]"><Bar w={120} /><Bar w="70%" h={30} /></div>)}</div></div></div>
  );
  if (top === "") return (
    <div className="page-shell"><Head /><div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]"><Rows n={7} /><div className="sk-box grid content-start gap-3 p-4">{range(5).map((i) => <Bar key={i} w={`${55 + ((i * 17) % 40)}%`} />)}</div></div></div>
  );
  return <div className="page-shell"><Head /><Rows n={9} /></div>;
}
