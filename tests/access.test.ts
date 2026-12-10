import { describe, expect, it, beforeAll } from "vitest";
import { taskAccessFor, canEditEntry, canDeleteEntry, pageLevel, docAccess } from "@/lib/access";
import { run, now } from "@/lib/db";

const creator = { id: "u_creator", is_admin: 0 };
const assignee = { id: "u_assignee", is_admin: 0 };
const viewer = { id: "u_viewer", is_admin: 0 };
const admin = { id: "u_admin", is_admin: 1 };
const task = { created_by: creator.id };
const assignees = [assignee.id];

describe("task access (creator + assignees edit, everyone else views)", () => {
  it.each([
    ["creator", creator, { view: true, edit: true, manage: true, role: "creator" }],
    ["assignee", assignee, { view: true, edit: true, manage: false, role: "assignee" }],
    ["viewer", viewer, { view: true, edit: false, manage: false, role: "viewer" }],
    ["admin", admin, { view: true, edit: true, manage: true, role: "admin" }],
  ])("%s", (_n, user, expected) => {
    expect(taskAccessFor(task, assignees, user)).toEqual(expected);
  });

  it("someone who is both creator and assignee is still the creator", () => {
    expect(taskAccessFor(task, [creator.id], creator).role).toBe("creator");
  });

  it("only the author can edit an entry; author or task manager can remove it", () => {
    const entry = { author_id: assignee.id, deleted_at: null };
    const a = (u: typeof creator) => taskAccessFor(task, assignees, u);
    expect(canEditEntry(entry, a(assignee), assignee)).toBe(true);
    expect(canEditEntry(entry, a(creator), creator)).toBe(false);
    expect(canEditEntry(entry, a(viewer), viewer)).toBe(false);
    expect(canDeleteEntry(entry, a(creator), creator)).toBe(true);
    expect(canDeleteEntry(entry, a(viewer), viewer)).toBe(false);
    expect(canEditEntry({ ...entry, deleted_at: 1 }, a(assignee), assignee)).toBe(false);
  });

  it("an assignee removed from the task loses edit rights on their own entries", () => {
    const entry = { author_id: assignee.id, deleted_at: null };
    const after = taskAccessFor(task, [], assignee);
    expect(canEditEntry(entry, after, assignee)).toBe(false);
  });
});

describe("page sharing (inherited)", () => {
  beforeAll(() => {
    const t = now();
    for (const u of [creator, assignee, viewer, admin]) {
      run("INSERT INTO users (id, name, color, is_admin, active, created_at) VALUES (?,?,?,?,1,?)", u.id, u.id, "#000", u.is_admin, t);
    }
    const page = (id: string, parent: string | null, vis: string, owner: string) =>
      run("INSERT INTO pages (id, parent_id, kind, title, visibility, owner_id, position, created_by, created_at, updated_by, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        id, parent, "page", id, vis, owner, 1, owner, t, owner, t);
    page("wiki", null, "workspace", creator.id);
    page("wiki_child", "wiki", "workspace", creator.id);
    page("secret", null, "private", creator.id);
    page("secret_child", "secret", "private", creator.id);
    page("restricted", null, "workspace", creator.id);
    page("restricted_child", "restricted", "workspace", creator.id);
    run("INSERT INTO page_permissions (page_id, user_id, level) VALUES ('restricted', '*', 'view')");
    run("INSERT INTO page_permissions (page_id, user_id, level) VALUES ('restricted', ?, 'edit')", assignee.id);
    run("INSERT INTO page_permissions (page_id, user_id, level) VALUES ('secret_child', ?, 'comment')", viewer.id);
  });

  it("workspace pages are open to everyone by default", () => {
    expect(pageLevel("wiki_child", viewer)).toBe("full");
  });
  it("private pages are owner-only unless someone is added", () => {
    expect(pageLevel("secret", creator)).toBe("full");
    expect(pageLevel("secret", viewer)).toBe("none");
    expect(pageLevel("secret_child", assignee)).toBe("none");
    expect(pageLevel("secret_child", viewer)).toBe("comment");
  });
  it("restrictions inherit to sub-pages; per-person overrides beat 'everyone'", () => {
    expect(pageLevel("restricted_child", viewer)).toBe("view");
    expect(pageLevel("restricted_child", assignee)).toBe("edit");
    expect(pageLevel("restricted_child", admin)).toBe("full");
  });
  it("live-editing docs follow the same rules", () => {
    expect(docAccess("page:restricted", viewer)).toBe("read");
    expect(docAccess("page:restricted", assignee)).toBe("write");
    expect(docAccess("page:secret", viewer)).toBe("none");
  });
});

describe("admin powers on tasks", () => {
  it("an admin who is neither creator nor assignee can manage (reassign) any task; the creator keeps that power", () => {
    const t = { created_by: "u_creator" };
    expect(taskAccessFor(t, ["u_assignee"], { id: "u_admin", is_admin: 1 }).manage).toBe(true);
    expect(taskAccessFor(t, ["u_assignee"], { id: "u_creator", is_admin: 0 }).manage).toBe(true);
    expect(taskAccessFor(t, ["u_assignee"], { id: "u_assignee", is_admin: 0 }).manage).toBe(false);
  });
  it("an admin still cannot edit someone else's entry", () => {
    const acc = taskAccessFor({ created_by: "u_creator" }, ["u_assignee"], { id: "u_admin", is_admin: 1 });
    expect(canEditEntry({ author_id: "u_assignee", deleted_at: null }, acc, { id: "u_admin" })).toBe(false);
  });
});
