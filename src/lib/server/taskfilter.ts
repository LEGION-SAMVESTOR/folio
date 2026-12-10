import "server-only";
import { cookies } from "next/headers";
import { ACTIVE_FILTER } from "../workcfg";

/** Turns the task-list filter params into listTasks options (status "active" = the Active preset; Hold hidden by param or remembered cookie). */
export async function statusFilter(sp: { status?: string; hold?: string }) {
  const remembered = (await cookies()).get("folio-hide-hold")?.value === "1";
  const hideHold = sp.hold === "hide" || (sp.hold !== "show" && remembered);
  const active = sp.status === "active";
  return {
    hideHold,
    status: active ? undefined : sp.status || undefined,
    statuses: active ? ACTIVE_FILTER : undefined,
    hideStatuses: hideHold ? ["hold"] : undefined,
  };
}
