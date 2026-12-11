import { all } from "../db";
import type { TaskField } from "../taskfields";

export function taskFields(withArchived = false): TaskField[] {
  return all<Omit<TaskField, "options"> & { options: string }>(`SELECT id, name, type, options, in_list, position, archived_at FROM task_fields ${withArchived ? "" : "WHERE archived_at IS NULL"} ORDER BY position, created_at`)
    .map((f) => { let options: string[] = []; try { options = JSON.parse(f.options); } catch { /* none */ } return { ...f, options }; });
}
