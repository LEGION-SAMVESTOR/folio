import type { ReactNode } from "react";

export function PageShell({ title, icon, actions, children, subtitle, wide }: { title: ReactNode; icon?: ReactNode; actions?: ReactNode; children: ReactNode; subtitle?: ReactNode; wide?: boolean }) {
  return (
    <div className={`mx-auto w-full px-6 pb-24 pt-12 md:px-12 ${wide ? "max-w-[1400px]" : "max-w-[1100px]"}`}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-3 text-[32px] font-bold leading-tight">{icon && <span className="text-muted">{icon}</span>}{title}</h1>
          {subtitle && <div className="mt-1 text-muted">{subtitle}</div>}
        </div>
        {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}
