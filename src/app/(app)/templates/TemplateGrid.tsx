"use client";
import { useRouter } from "next/navigation";
import { useAction } from "@/components/ui";
import { createPageFromTemplate } from "@/app/actions/pages";

export function TemplateGrid({ templates }: { templates: { id: string; title: string; icon: string; description: string }[] }) {
  const { run } = useAction();
  const router = useRouter();
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
      {templates.map((t) => (
        <button key={t.id} className="card flex flex-col items-start gap-2 p-4 text-left hover:bg-hover" onClick={async () => {
          const id = await run(() => createPageFromTemplate(t.id, null));
          if (id) router.push(`/p/${id}`);
        }}>
          <span className="text-3xl">{t.icon}</span>
          <span className="font-semibold">{t.title}</span>
          <span className="text-sm text-muted">{t.description}</span>
        </button>
      ))}
    </div>
  );
}
