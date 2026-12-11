import Link from "next/link";
import { FileQuestion } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-[70dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <FileQuestion size={44} className="text-faint" />
      <h1 className="page-title text-[24px] font-semibold">There&apos;s nothing here</h1>
      <p className="max-w-[420px] text-muted">The link may be wrong, or it was deleted. Deleted tasks and pages are in Trash, where they can be restored.</p>
      <div className="flex gap-2"><Link className="btn btn-primary" href="/">Go to Home</Link><Link className="btn btn-outline" href="/trash">Open Trash</Link></div>
    </div>
  );
}
