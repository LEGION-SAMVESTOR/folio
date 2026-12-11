import { describe, expect, it } from "vitest";
import {
  CARTOONS, CSS_LIMIT, DEFAULT_PREFS, PRESETS, cleanCss, cleanImageUrl, contrastRatio, ensureContrast, mergePrefs, prefsToCss, prefsToDataAttrs, readableOn, resolvePalette, sanitizePrefs,
} from "@/lib/appearance";

/** Pull one declaration out of the first block that matches `selector`. */
function decl(css: string, selector: string, prop: string): string | undefined {
  const blocks = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter((m) => m[1].trim() === selector);
  for (const b of blocks.reverse()) {
    const m = b[2].match(new RegExp(`(?:^|;)\\s*${prop.replace(/[-]/g, "\\-")}\\s*:\\s*([^;]+);`));
    if (m) return m[1].trim();
  }
  return undefined;
}

describe("contrastRatio", () => {
  it("black on white is 21:1 and is symmetric", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBe(21);
    expect(contrastRatio("#ffffff", "#000000")).toBe(21);
  });
  it("identical colours are 1:1, shorthand hex works", () => {
    expect(contrastRatio("#777", "#777777")).toBe(1);
  });
  it("matches known WCAG values", () => {
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 1);
    expect(contrastRatio("#777777", "#ffffff")).toBeLessThan(4.5);
  });
  it("every preset's text passes AA on its own background and cards", () => {
    for (const p of PRESETS) {
      expect(contrastRatio(p.palette.fg, p.palette.bg), p.id).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(p.palette.fg, p.palette.card), p.id).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("readableOn picks the stronger of light/dark text", () => {
    expect(readableOn("#ffd43b")).toBe("#14120f");
    expect(readableOn("#14161b")).toBe("#ffffff");
  });
});

describe("readable colours", () => {
  const SURFACES = ["--bg", "--bg-sidebar", "--bg-subtle", "--bg-elevated", "--bg-card"];
  const accents = [undefined, "#ff0000", "#ffff00", "#0000ff", "#00ff00", "#000000", "#ffffff", "#808080", "#5a1f7a"];
  for (const p of PRESETS) for (const accent of accents) {
    it(`${p.name} with accent ${accent ?? "default"}`, () => {
      const css = prefsToCss({ theme: { [p.scheme]: p.id }, colors: { [p.scheme]: accent ? { accent } : {} } }, p.scheme);
      const v = (k: string) => decl(css, "html:root", k)!;
      for (const s of SURFACES) {
        expect(contrastRatio(v("--fg"), v(s)), `text on ${s}`).toBeGreaterThanOrEqual(7);
        for (const t of ["--fg-muted", "--fg-faint", "--accent-ink", "--danger", "--success", "--warning"])
          expect(contrastRatio(v(t), v(s)), `${t} on ${s}`).toBeGreaterThanOrEqual(4.5);
        for (const t of ["--control", "--accent"]) expect(contrastRatio(v(t), v(s)), `${t} on ${s}`).toBeGreaterThanOrEqual(3);
      }
      for (const k of ["accent-fill", "danger", "success"]) expect(contrastRatio(v(`--${k}`), v(k === "accent-fill" ? "--accent-fg" : `--${k}-fg`)), k).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(v("--accent-fill-hover"), v("--accent-fg"))).toBeGreaterThanOrEqual(4.5);
      // secondary text stays in order: main, muted, hint
      expect(contrastRatio(v("--fg"), v("--bg"))).toBeGreaterThanOrEqual(contrastRatio(v("--fg-muted"), v("--bg")));
      expect(contrastRatio(v("--fg-muted"), v("--bg"))).toBeGreaterThanOrEqual(contrastRatio(v("--fg-faint"), v("--bg")));
    });
  }
  it("rescues a custom background that fights the preset's text", () => {
    const css = prefsToCss({ colors: { light: { bg: "#222222", sidebar: "#1c1c1c", card: "#2a2a2a" } } }, "light");
    expect(contrastRatio(decl(css, "html:root", "--fg")!, "#222222")).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(decl(css, "html:root", "--fg-faint")!, "#2a2a2a")).toBeGreaterThanOrEqual(4.5);
  });
  it("leaves a colour alone when it already reads", () => expect(ensureContrast("#000000", ["#ffffff"], 7)).toBe("#000000"));
});

describe("prefsToCss — presets", () => {
  it("defaults render Paper on html:root and Midnight Ink on html.dark", () => {
    const css = prefsToCss(DEFAULT_PREFS);
    expect(decl(css, "html:root", "--bg")).toBe("#fbfaf7");
    expect(decl(css, "html.dark", "--bg")).toBe("#14161b");
    expect(decl(css, "html.dark", "color-scheme")).toBe("dark");
    expect(decl(css, "html:root", "--font-body")).toContain("Instrument Sans Variable");
    expect(decl(css, "html:root", "--row-h")).toBe("34px");
  });
  it("switching presets changes the palette for that scheme only", () => {
    const css = prefsToCss({ theme: { mode: "dark", light: "sepia", dark: "forest" } });
    expect(decl(css, "html:root", "--bg")).toBe("#f4ecd8");
    expect(decl(css, "html.dark", "--bg")).toBe("#121a16");
    expect(decl(css, "html.dark", "--accent")).toBe("#6fcf97");
  });
  it("a preset id from the wrong scheme falls back to the default", () => {
    const p = sanitizePrefs({ theme: { light: "midnight", dark: "paper" } });
    expect(p.theme.light).toBe("paper");
    expect(p.theme.dark).toBe("midnight");
  });
  it("single-scheme output puts that palette on html:root", () => {
    const css = prefsToCss({}, "dark");
    expect(decl(css, "html:root", "--bg")).toBe("#14161b");
    expect(css).not.toContain("html.dark");
  });
});

describe("prefsToCss — overrides", () => {
  it("colour overrides apply per scheme and accent text is computed for contrast", () => {
    const css = prefsToCss({ colors: { light: { accent: "#FFD43B", bg: "#ffffff" }, dark: {} } });
    expect(decl(css, "html:root", "--accent-fill")).toBe("#ffd43b");
    expect(decl(css, "html:root", "--accent-fg")).toBe("#14120f");
    expect(decl(css, "html:root", "--bg")).toBe("#ffffff");
    expect(decl(css, "html.dark", "--accent")).toBe("#f08a4b");
  });
  it("personal status / priority / entry colours become variables", () => {
    const css = prefsToCss({ status: { done: "#00ff00", bogus: "#123456" }, priority: { urgent: "#ff0000" }, entry: { blocker: "#abc" } });
    expect(decl(css, "html:root", "--status-done")).toBe("#00ff00");
    expect(decl(css, "html:root", "--priority-urgent")).toBe("#ff0000");
    expect(decl(css, "html:root", "--entry-blocker")).toBe("#abc");
    expect(css).not.toContain("--status-bogus");
  });
  it("density, roundness, type and layout map onto tokens", () => {
    const css = prefsToCss({ layout: { density: "compact", roundness: "square", shadow: 0, sidebarWidth: 300 }, type: { body: "inter", display: "lora", size: 16, leading: 1.7 } });
    expect(decl(css, "html:root", "--row-h")).toBe("28px");
    expect(decl(css, "html:root", "--space")).toBe("0.8");
    expect(decl(css, "html:root", "--radius")).toBe("3px");
    expect(decl(css, "html:root", "--shadow-strength")).toBe("0");
    expect(decl(css, "html:root", "--sidebar-w")).toBe("300px");
    expect(decl(css, "html:root", "--text-base")).toBe("16px");
    expect(decl(css, "html:root", "--font-display")).toContain("Lora Variable");
  });
  it("icon rules only appear when moved off the defaults", () => {
    expect(prefsToCss({})).not.toContain("svg.lucide");
    const css = prefsToCss({ icons: { stroke: 1.5, size: 120, color: "accent" } });
    expect(css).toContain("svg.lucide { stroke-width: var(--icon-stroke); }");
    expect(css).toContain("zoom: var(--icon-scale)");
    expect(decl(css, "html:root", "--icon-color")).toBe("var(--accent-icon)");
  });
  it("glass sets --glass and --panel-blur", () => {
    const css = prefsToCss({ background: { glass: true, glassBlur: 20, glassOpacity: 60 } });
    expect(decl(css, "html:root", "--glass")).toBe("0.4");
    expect(decl(css, "html:root", "--panel-blur")).toBe("20px");
    expect(decl(prefsToCss({}), "html:root", "--glass")).toBe("0");
  });
  it("custom background image is emitted only for safe URLs", () => {
    expect(decl(prefsToCss({ background: { kind: "image", image: "/api/files/abc.jpg" } }), "html:root", "--bg-image")).toBe(`url("/api/files/abc.jpg")`);
    expect(prefsToCss({ background: { kind: "image", image: `x"); } body { display:none` } })).not.toContain("--bg-image");
    expect(cleanImageUrl("javascript:alert(1)")).toBe("");
  });
  it("office default layers under personal prefs", () => {
    const office = { theme: { light: "rose" }, layout: { density: "roomy" } };
    const merged = mergePrefs(office, { layout: { roundness: "soft" } });
    expect(merged.theme.light).toBe("rose");
    expect(merged.layout.density).toBe("roomy");
    expect(merged.layout.roundness).toBe("soft");
    expect(resolvePalette(merged, "light").accent).toBe("#c2456b");
  });
});

describe("prefsToCss — clamping and validation", () => {
  it("clamps numbers into range", () => {
    const p = sanitizePrefs({
      type: { size: 40, leading: 0.2 }, layout: { shadow: 9, sidebarWidth: 10 }, icons: { stroke: 99, size: 5 },
      background: { blur: -4, dim: 400, stars: { density: 9999, shoot: 50, shootFreq: 0, twinkle: "fast" } },
    });
    expect(p.type.size).toBe(17);
    expect(p.type.leading).toBe(1.2);
    expect(p.layout.shadow).toBe(2);
    expect(p.layout.sidebarWidth).toBe(200);
    expect(p.icons.stroke).toBe(3);
    expect(p.icons.size).toBe(80);
    expect(p.background.blur).toBe(0);
    expect(p.background.dim).toBe(90);
    expect(p.background.stars.density).toBe(200);
    expect(p.background.stars.shoot).toBe(8);
    expect(p.background.stars.shootFreq).toBe(3);
    expect(p.background.stars.twinkle).toBe(100);
    const css = prefsToCss({ type: { size: 3 } });
    expect(decl(css, "html:root", "--text-base")).toBe("13px");
  });
  it("whitelists enums and drops junk", () => {
    const p = sanitizePrefs({
      theme: { mode: "neon" }, layout: { density: "huge" }, icons: { style: "3d", color: "red; background:url(x)" },
      background: { kind: "video" }, landing: "/admin", taskView: "table", type: { body: "Comic Sans" },
      sidebar: { sections: ["tasks", "nope", "tasks", "home"] }, colors: { light: { accent: "red" } },
    });
    expect(p.theme.mode).toBe("system");
    expect(p.layout.density).toBe("cosy");
    expect(p.icons.style).toBe("outline");
    expect(p.icons.color).toBe("");
    expect(p.background.kind).toBe("none");
    expect(p.landing).toBe("/");
    expect(p.taskView).toBe("board");
    expect(p.type.body).toBe("instrument");
    expect(p.sidebar.sections).toEqual(["tasks", "home", "kb"]); // saved before the Knowledge Base existed
    expect(sanitizePrefs({ sidebar: { sections: ["tasks"], v: 1 } }).sidebar.sections).toEqual(["tasks"]); // hidden on purpose
    expect(p.colors.light.accent).toBeUndefined();
  });
  it("garbage input still produces full defaults", () => {
    expect(sanitizePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(sanitizePrefs("nope")).toEqual(DEFAULT_PREFS);
  });
  it("custom CSS is capped and can never close its <style> tag", () => {
    const evil = "a{}</style><script>alert(1)</script>";
    expect(cleanCss(evil)).not.toMatch(/<\/style/i);
    expect(cleanCss("x".repeat(CSS_LIMIT + 500))).toHaveLength(CSS_LIMIT);
    expect(sanitizePrefs({ customCss: "</STYLE>" }).customCss).toBe(">");
  });
  it("data attributes reflect the choices", () => {
    expect(prefsToDataAttrs({ theme: { mode: "dark" }, icons: { status: "dot" }, background: { kind: "stars", glass: true } })).toMatchObject({
      "data-mode": "dark", "data-status-marker": "dot", "data-bg": "stars", "data-glass": "on",
    });
  });
});

describe("cartoon style", () => {
  for (const c of CARTOONS) for (const scheme of ["light", "dark"] as const) {
    it(`${c.name} ${scheme} reads everywhere`, () => {
      const css = prefsToCss({ style: "cartoon", cartoon: c.id }, scheme);
      const v = (k: string) => decl(css, "html:root", k)!;
      for (const s of ["--bg", "--bg-sidebar", "--bg-subtle", "--bg-elevated", "--bg-card"]) {
        expect(contrastRatio(v("--fg"), v(s)), s).toBeGreaterThanOrEqual(7);
        for (const t of ["--fg-muted", "--fg-faint", "--accent-ink", "--danger", "--success", "--warning"]) expect(contrastRatio(v(t), v(s)), `${t} on ${s}`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(v("--control"), v(s)), `control on ${s}`).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(c[scheme].ink, v(s)), `outline on ${s}`).toBeGreaterThanOrEqual(3);
      }
      expect(contrastRatio(v("--accent-fill"), v("--accent-fg"))).toBeGreaterThanOrEqual(4.5);
    });
  }
  it("uses its own palette and lettering, leaving the body font and saved colours alone", () => {
    const p = { style: "cartoon", cartoon: "gadget", colors: { dark: { accent: "#ff0000", bg: "#123456" } }, type: { body: "lora", display: "lora" } };
    const css = prefsToCss(p, "dark");
    expect(decl(css, "html:root", "--bg")).toBe("#0a0e0a");
    expect(decl(css, "html:root", "--font-display")).toContain("Fredoka");
    expect(decl(css, "html:root", "--font-body")).toContain("Lora");
    expect(sanitizePrefs(p).colors.dark.accent).toBe("#ff0000");
    expect(decl(prefsToCss({ ...p, style: "standard" }, "dark"), "html:root", "--bg")).toBe("#123456");
  });
  it("keeps at most four safe pictures per palette", () => {
    const { pictures } = sanitizePrefs({ pictures: { mode: "front", classic: ["/api/files/a.webp", "/api/files/a.webp", "javascript:x", "/api/files/b.webp", "/api/files/c.webp", "/api/files/d.webp", "/api/files/e.webp"], gadget: "nope" } });
    expect(pictures.mode).toBe("front");
    expect(pictures.classic).toEqual(["a", "b", "c", "d"].map((x) => `/api/files/${x}.webp`));
    expect(pictures.gadget).toEqual([]);
  });
});

describe("motion", () => {
  it("defaults to subtle and rejects anything unknown", () => {
    expect(sanitizePrefs({}).motion).toBe("subtle");
    expect(sanitizePrefs({ motion: "wild" }).motion).toBe("subtle");
    expect(prefsToDataAttrs({ motion: "off" })["data-motion"]).toBe("off");
  });
});
