import { listTasks } from "./queries";
import type { TaskWithMeta } from "../types";

/** My open work for the review: assigned to me, or mine with nobody assigned. Hold and Paused are only counted. */
export function reviewTasks(userId: string): { tasks: TaskWithMeta[]; parked: number } {
  const mine = listTasks({ scope: "mine", userId, kind: "work" }).filter((t) => t.assignees.includes(userId) || !t.assignees.length);
  const tasks = mine.filter((t) => t.status !== "hold" && t.status !== "paused");
  return { tasks, parked: mine.length - tasks.length };
}
