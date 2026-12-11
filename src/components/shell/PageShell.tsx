import type { ReactNode } from "react";

/** The frame every screen shares. `narrow` keeps reading-style content to a comfortable line, on the same left edge. */
export function PageShell({ title, icon, actions, children, subtitle, narrow }: { title: ReactNode; icon?: ReactNode; actions?: ReactNode; children: ReactNode; subtitle?: ReactNode; narrow?: boolean }) {
  return (
    <div className="page-shell">
      <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2">
        <h1 className="page-title screen-title mr-auto flex min-w-0 items-center gap-2.5 text-[26px] font-bold leading-[1.25]">{icon && <span className="text-muted [&_svg]:size-[22px]">{icon}</span>}{title}</h1>
        {actions && <div className="no-print flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
        {subtitle && <div className="-mt-1 w-full text-muted max-md:order-3">{subtitle}</div>}
      </div>
      {narrow ? <div className="max-w-[860px]">{children}</div> : children}
    </div>
  );
}
