import { expect, it } from "vitest";
import { notionToBlocks } from "@/lib/notionblocks";
import { tidyMarkdown } from "@/lib/notionzip";

// stands in for the editor's reader: one paragraph, text as given
const plain = async (md: string) => [{ type: "paragraph", content: [{ type: "text", text: md, styles: {} }] }];
const read = (md: string) => notionToBlocks(md, plain);
const text = (b: any) => b.content.map((c: any) => c.text).join("");

it("keeps code inside a list as code, under its bullet", async () => {
  const [a] = await read("- one\n    - two\n        \n        ```css\n        a {\n          b: 1;\n        }\n        ```\n        \n    - three");
  expect(a.children!.map((c) => c.type)).toEqual(["bulletListItem", "bulletListItem"]);
  const code = a.children![0].children![0];
  expect([code.type, code.props!.language, text(code)]).toEqual(["codeBlock", "css", "a {\n  b: 1;\n}"]);
});
it("keeps single line breaks and HTML that's meant to be read", async () => {
  const [p] = await read("Example\n<div class=\"card\">\n</div>");
  expect(text(p)).toBe("Example\n<div class=\"card\">\n</div>");
});
it("joins bold that runs over blank lines", async () => {
  const bs = await read("**one\n\ntwo**\n\nthree");
  expect(bs.map(text)).toEqual(["**one\n\ntwo**", "three"]);
});
it("leaves out empty bullets, keeps numbers going and reads ticks", async () => {
  const bs = await read("- \n1. a\n2. b\n- [x] c");
  expect(bs.map((b) => [b.type, b.props])).toEqual([["numberedListItem", {}], ["numberedListItem", { start: 2 }], ["checkListItem", { checked: true }]]);
});
it("drops a notebook's box that only links to its notes", () => {
  expect(tidyMarkdown("<aside>\n\n### Notes\n\n---\n\n[Untitled](GSAP/Untitled%201.csv)\n\n</aside>\n\nhello").trim()).toBe("hello");
});
