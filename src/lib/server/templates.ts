import "server-only";
import type { FolioPartialBlock } from "@/components/editor/schema";

const p = (text = ""): FolioPartialBlock => ({ type: "paragraph", content: text });
const h = (level: 1 | 2 | 3, text: string): FolioPartialBlock => ({ type: "heading", props: { level }, content: text });
const b = (text: string): FolioPartialBlock => ({ type: "bulletListItem", content: text });
const todo = (text: string): FolioPartialBlock => ({ type: "checkListItem", content: text });
const callout = (emoji: string, text: string, tone = "default"): FolioPartialBlock => ({ type: "callout", props: { emoji, tone }, content: text } as any);
const table = (rows: string[][]): FolioPartialBlock => ({
  type: "table",
  content: { type: "tableContent", headerRows: 1, rows: rows.map((r) => ({ cells: r })) },
} as any);

export type Template = { id: string; title: string; icon: string; description: string; blocks: () => FolioPartialBlock[] };

export const TEMPLATES: Template[] = [
  {
    id: "meeting", title: "Meeting notes", icon: "🗓️", description: "Agenda, notes, decisions and action items",
    blocks: () => [
      callout("🗓️", "Date: · Attendees: · Client:", "blue"),
      h(2, "Agenda"), b(""), h(2, "Notes"), p(), h(2, "Decisions"), b(""), h(2, "Action items"), todo(""),
    ],
  },
  {
    id: "sop", title: "SOP", icon: "📋", description: "Standard operating procedure with steps and checks",
    blocks: () => [
      callout("🎯", "Purpose: what this procedure achieves and when to use it.", "green"),
      h(2, "Owner"), p("Who maintains this SOP."),
      h(2, "Before you start"), todo("Access to …"), todo("Files from …"),
      h(2, "Steps"), { type: "numberedListItem", content: "" }, { type: "numberedListItem", content: "" },
      h(2, "Quality checks"), todo(""),
      h(2, "Common mistakes"), b(""),
    ],
  },
  {
    id: "onboarding", title: "Client onboarding", icon: "🤝", description: "Checklist for starting with a new client",
    blocks: () => [
      h(2, "Client details"),
      table([["Field", "Value"], ["Company", ""], ["Main contact", ""], ["Email / phone", ""], ["Store URL", ""], ["Start date", ""]]),
      h(2, "Access"), todo("Shopify staff account"), todo("Google Analytics"), todo("Meta Business / Ads"), todo("Google Drive folder"),
      h(2, "Kick-off"), todo("Kick-off call scheduled"), todo("Goals & KPIs agreed"), todo("Reporting cadence agreed"),
      h(2, "Notes"), p(),
    ],
  },
  {
    id: "wiki", title: "Wiki page", icon: "📚", description: "A documented topic with overview and FAQ",
    blocks: () => [callout("ℹ️", "Owner: · Last reviewed:"), h(2, "Overview"), p(), h(2, "Details"), p(), h(2, "FAQ"), { type: "toggleListItem", content: "Question?" } as any],
  },
  {
    id: "brief", title: "Project brief", icon: "🚀", description: "Problem, goals, scope, timeline",
    blocks: () => [
      h(2, "Problem"), p(), h(2, "Goals"), b(""), h(2, "Scope"), h(3, "In scope"), b(""), h(3, "Out of scope"), b(""),
      h(2, "Timeline"), table([["Milestone", "Date", "Owner"], ["", "", ""]]), h(2, "Risks"), b(""),
    ],
  },
  {
    id: "bug", title: "Bug report", icon: "🐞", description: "Steps to reproduce, expected vs actual",
    blocks: () => [
      callout("🐞", "Severity: · Found on: · Browser/device:", "red"),
      h(2, "Steps to reproduce"), { type: "numberedListItem", content: "" }, h(2, "Expected"), p(), h(2, "Actual"), p(), h(2, "Screenshots"), p(),
    ],
  },
  {
    id: "weekly", title: "Weekly report", icon: "📈", description: "Wins, numbers, blockers, next week",
    blocks: () => [h(2, "Wins"), b(""), h(2, "Numbers"), table([["Metric", "This week", "Last week"], ["", "", ""]]), h(2, "Blockers"), b(""), h(2, "Next week"), todo("")],
  },
];
