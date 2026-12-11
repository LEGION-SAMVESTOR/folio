import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { makePlan, parseNotionDate, readExport, resolveIn, rewriteLinks, splitPage, tidyMarkdown, unzip } from "@/lib/notionzip";

const h = (n: number) => n.toString(16).padStart(32, "0");
export async function sample(nested = true) {
  const K = "Knowledge Base";
  const z = new JSZip();
  z.file(`${K} ${h(1)}.md`, `# Knowledge Base\n\n[Notes](Knowledge%20Base/Notes%20${h(2)}.csv)\n`);
  z.file(`${K}/Notes ${h(2)}.csv`, "Name,Status\nView only,Inbox\n");
  z.file(`${K}/Notes ${h(2)}_all.csv`, `﻿Name,Status,Notebook,Topics,Created,Archive\n"Cart drawer, v2",Finalized,React JS (https://www.notion.so/React-JS-${h(21)}?pvs=21),"CRO (${h(31)}), Speed (${h(32)})","March 3, 2025 10:30 AM",No\nLoose idea,Drafting,,,"March 4, 2025",No\nOld one,Inbox,Liquid,,,Yes\nTable only,Drafting,Liquid,CRO,,No\n`);
  z.file(`${K}/Notes/Cart drawer, v2 ${h(11)}.md`, `# Cart drawer, v2\n\nStatus: Finalized\nNotebook: React JS (../Notebooks/React%20JS%20${h(21)}.md)\nTopics: CRO (../Topics/CRO%20${h(31)}.md), Speed (../Topics/Speed%20${h(32)}.md)\nCreated: March 3, 2025 10:30 AM\n\nUse a **drawer**.\nNote: this line is not a property\n\n![shot](Cart%20drawer,%20v2/shot%20(1).png)\n\nSee [the idea](Loose%20idea%20${h(12)}.md) and [web](https://example.com).\n`);
  z.file(`${K}/Notes/Cart drawer, v2/shot (1).png`, Buffer.from([137, 80, 78, 71]));
  z.file(`${K}/Notes/Cart drawer, v2/Details ${h(41)}.md`, "# Details\n\nmore\n");
  z.file(`${K}/Notes/Loose idea ${h(12)}.md`, "# Loose idea\n\nStatus: Drafting\n\ntext\n");
  z.file(`${K}/Notes/Old one ${h(13)}.md`, "# Old one\n\nStatus: Inbox\nNotebook: Liquid\nArchive: Yes\n\n<aside>\n💡 careful\n</aside>\n");
  z.file(`${K}/Notebooks ${h(3)}_all.csv`, "Name,Notes\nReact JS,\nreact js,\nLiquid,\n");
  z.file(`${K}/Notebooks/React JS ${h(21)}.md`, "# React JS\n\n[Notes](../Notes.csv)\n");
  z.file(`${K}/Notebooks/react js ${h(22)}.md`, "# react js\n");
  z.file(`${K}/Topics ${h(4)}_all.csv`, "Name\nCRO\nSpeed\n");
  z.file(`${K}/Topics/CRO ${h(31)}.md`, "# CRO\n");
  z.file(`${K}/Topics/Speed ${h(32)}.md`, "# Speed\n");
  z.file(`Meeting ${h(5)}.md`, "# Meeting\n");
  if (!nested) return z.generateAsync({ type: "nodebuffer" });
  const outer = new JSZip();
  outer.file("ExportBlock-1-Part-1.zip", await z.generateAsync({ type: "nodebuffer" }));
  return outer.generateAsync({ type: "nodebuffer" });
}
const plan = async () => makePlan(readExport(await unzip(await sample())));

describe("Notion export", () => {
  it("finds the tables and what they are", async () => {
    const ex = readExport(await unzip(await sample()));
    expect(ex.dbs.map((d) => [d.name, d.role, d.rows]).sort()).toEqual([["Notebooks", "notebooks", 3], ["Notes", "notes", 4], ["Topics", "topics", 2]]);
  });
  it("reads each note with its notebook, topics, status and date", async () => {
    const { notes } = await plan();
    expect(notes.map((n) => n.title).sort()).toEqual(["Cart drawer, v2", "Loose idea", "Old one", "Table only"]);
    const a = notes.find((n) => n.title.startsWith("Cart"))!;
    expect(a).toMatchObject({ status: "finalized", notebook: "React JS", topics: ["CRO", "Speed"], archived: false });
    expect(new Date(a.created!).getFullYear()).toBe(2025);
    expect(a.body.startsWith("Use a **drawer**.\nNote: this line")).toBe(true);
    expect(a.children.map((c) => c.title)).toEqual(["Details"]);
    expect(notes.find((n) => n.title === "Old one")).toMatchObject({ archived: true, notebook: "Liquid" });
  });
  it("a note with no notebook goes to the Inbox", async () => {
    expect((await plan()).notes.find((n) => n.title === "Loose idea")).toMatchObject({ status: "inbox", notebook: null, toInbox: true });
  });
  it("keeps rows that have no page of their own", async () => {
    expect((await plan()).notes.find((n) => n.title === "Table only")).toMatchObject({ status: "drafting", notebook: "Liquid", topics: ["CRO"] });
  });
  it("joins the same notebook listed twice", async () => {
    const p = await plan();
    expect(p.notebooks).toEqual(["React JS", "Liquid"]);
    expect(p.merged).toEqual(["React JS"]);
  });
  it("says what it leaves out", async () => {
    expect((await plan()).skipped.sort()).toEqual(["Knowledge Base", "Meeting"]);
  });
  it("finds links kept only on the notebook's side", async () => {
    const z = new JSZip();
    z.file(`Notes ${h(2)}.csv`, "Name\nOne\n");
    z.file(`Notes/One ${h(11)}.md`, "# One\n\nhello\n");
    z.file(`Notebooks ${h(3)}.csv`, `Name,Pages\nLiquid,One (Notes/One%20${h(11)}.md)\n`);
    z.file(`Notebooks/Liquid ${h(21)}.md`, `# Liquid\n\nPages: One (../Notes/One%20${h(11)}.md)\n`);
    const p = makePlan(readExport(await unzip(await z.generateAsync({ type: "nodebuffer" }))));
    expect(p.notes[0].notebook).toBe("Liquid");
  });
  it("lets the person say which table is which", async () => {
    const ex = readExport(await unzip(await sample()));
    const key = ex.dbs.find((d) => d.name === "Topics")!.key;
    expect(makePlan(ex, { [key]: "skip" }).topics).toEqual([]);
  });
  it("rewrites pictures and links", () => {
    const files = new Set(["a/b/shot (1).png", "a/c.md"]);
    const out = rewriteLinks("![x](b/shot%20(1).png) [c](c.md) [w](https://e.com)", (t) => resolveIn(files, "a/n.md", t));
    expect(out).toBe("![x](a/b/shot (1).png) [c](a/c.md) [w](https://e.com)");
    expect(resolveIn(files, "a/n.md", "../../etc/passwd")).toBe(null);
  });
  it("small things", () => {
    expect(splitPage("# T\n\nURL: x\nhello", ["Name"]).body).toBe("URL: x\nhello");
    expect(tidyMarkdown("<aside>\n💡 hi\n</aside>")).toBe("> 💡 hi");
    expect(new Date(parseNotionDate("05/03/2025")!).getMonth()).toBe(2);
    expect(parseNotionDate("March 3, 2025 10:30 AM (IST) → March 4, 2025")).toBeTruthy();
    expect(parseNotionDate("soon")).toBe(null);
  });
  it("refuses something that isn't a zip", async () => {
    await expect(unzip(Buffer.from("hello"))).rejects.toThrow(/zip/);
  });
});
