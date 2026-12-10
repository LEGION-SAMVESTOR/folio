"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Client, User } from "@/lib/types";
import { compareClients, statusDef, statusesFor, TEAMS, type StatusDef, type Team } from "@/lib/workcfg";

export type ClientInfo = Pick<Client, "id" | "name" | "color" | "status" | "code" | "kind" | "sort_order" | "logo">;
type Work = { statuses: StatusDef[]; timeTracking: boolean; codeOrder: string[]; teams: Team[]; conversions: boolean };
type Session = Work & {
  me: User;
  users: User[];
  clients: ClientInfo[];
  tz: string;
  userMap: Map<string, User>;
  clientMap: Map<string, ClientInfo>;
  /** Clients in office order: ZW, KN, RW, AUJ, BM, others, internal workspaces. Personal excluded. */
  orderedClients: ClientInfo[];
  status: (id: string) => StatusDef;
  statusesForTeam: (team: string | null | undefined) => StatusDef[];
  /** Switched-on teams with their names, for pickers and filters. */
  teamList: { id: Team; name: string }[];
};

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ me, users, clients, tz, work, children }: {
  me: User; users: User[]; clients: ClientInfo[]; tz: string; work: Work; children: ReactNode;
}) {
  const value = useMemo<Session>(() => ({
    me, users, clients, tz, ...work,
    userMap: new Map(users.map((u) => [u.id, u])),
    clientMap: new Map(clients.map((c) => [c.id, c])),
    orderedClients: clients.filter((c) => c.kind !== "personal").sort((a, b) => compareClients(a, b, work.codeOrder)),
    status: (id) => statusDef(work.statuses, id),
    statusesForTeam: (team) => statusesFor(work.statuses, team),
    teamList: TEAMS.filter((t) => work.teams.includes(t.id)).map((t) => ({ id: t.id, name: t.name })),
  }), [me, users, clients, tz, work]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSession outside provider");
  return s;
}
