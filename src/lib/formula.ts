// A small Notion-style formula language.
//   prop("Price") * prop("Qty")
//   if(prop("Done"), "✅", "⏳")
//   dateBetween(prop("Due"), now(), "days")
//   prop("Status") == "Done" ? 1 : 0
// Operators: + - * / % ^, == != > < >= <=, and/or/not (also && || !), ternary ? :

type Tok = { t: "num" | "str" | "id" | "op" | "eof"; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      out.push({ t: "num", v: src.slice(i, j) }); i = j; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1, s = "";
      while (j < src.length && src[j] !== c) { if (src[j] === "\\" && j + 1 < src.length) { s += src[j + 1]; j += 2; } else s += src[j++]; }
      if (j >= src.length) throw new Error("Unclosed string");
      out.push({ t: "str", v: s }); i = j + 1; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      out.push({ t: "id", v: src.slice(i, j) }); i = j; continue;
    }
    const two = src.slice(i, i + 2);
    if (["==", "!=", ">=", "<=", "&&", "||"].includes(two)) { out.push({ t: "op", v: two }); i += 2; continue; }
    if ("+-*/%^()<>,!?:".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    throw new Error(`Unexpected “${c}”`);
  }
  out.push({ t: "eof", v: "" });
  return out;
}

type Node =
  | { k: "lit"; v: any }
  | { k: "call"; name: string; args: Node[] }
  | { k: "un"; op: string; a: Node }
  | { k: "bin"; op: string; a: Node; b: Node }
  | { k: "tern"; c: Node; a: Node; b: Node };

const PREC: Record<string, number> = { "||": 1, or: 1, "&&": 2, and: 2, "==": 3, "!=": 3, ">": 4, "<": 4, ">=": 4, "<=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6, "^": 7 };

function parse(src: string): Node {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];
  const expect = (v: string) => { const t = next(); if (t.v !== v) throw new Error(`Expected “${v}”`); };

  function primary(): Node {
    const t = next();
    if (t.t === "num") return { k: "lit", v: Number(t.v) };
    if (t.t === "str") return { k: "lit", v: t.v };
    if (t.t === "op" && t.v === "(") { const e = expr(); expect(")"); return e; }
    if (t.t === "op" && (t.v === "-" || t.v === "!")) return { k: "un", op: t.v, a: unary() };
    if (t.t === "id") {
      if (t.v === "true") return { k: "lit", v: true };
      if (t.v === "false") return { k: "lit", v: false };
      if (t.v === "not") return { k: "un", op: "!", a: unary() };
      if (peek().v === "(") {
        next();
        const args: Node[] = [];
        if (peek().v !== ")") { do { args.push(expr()); } while (peek().v === "," && next()); }
        expect(")");
        return { k: "call", name: t.v, args };
      }
      throw new Error(`Unknown name “${t.v}” — use prop("${t.v}")`);
    }
    throw new Error(t.t === "eof" ? "Formula ended early" : `Unexpected “${t.v}”`);
  }
  function unary(): Node { return primary(); }
  function binary(minPrec: number): Node {
    let left = unary();
    for (;;) {
      const t = peek();
      const op = t.t === "op" ? t.v : t.t === "id" && (t.v === "and" || t.v === "or") ? t.v : null;
      if (!op || PREC[op] === undefined || PREC[op] < minPrec) break;
      next();
      const right = binary(op === "^" ? PREC[op] : PREC[op] + 1);
      left = { k: "bin", op: op === "and" ? "&&" : op === "or" ? "||" : op, a: left, b: right };
    }
    return left;
  }
  function expr(): Node {
    const c = binary(1);
    if (peek().v === "?") { next(); const a = expr(); expect(":"); const b = expr(); return { k: "tern", c, a, b }; }
    return c;
  }
  const e = expr();
  if (peek().t !== "eof") throw new Error(`Unexpected “${peek().v}”`);
  return e;
}

const truthy = (v: any) => !(v == null || v === false || v === 0 || v === "" || (Array.isArray(v) && !v.length));
const num = (v: any) => (v instanceof Date ? v.getTime() : typeof v === "boolean" ? (v ? 1 : 0) : Number(v ?? 0));
const str = (v: any): string => (v == null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : Array.isArray(v) ? v.map(str).join(", ") : String(v));
const eq = (a: any, b: any) => {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (typeof a === "number" && typeof b === "number") return a === b;
  if (typeof a === "boolean" || typeof b === "boolean") return truthy(a) === truthy(b);
  return str(a) === str(b);
};

const UNIT_MS: Record<string, number> = { minutes: 60e3, hours: 3600e3, days: 86400e3, weeks: 7 * 86400e3 };

function addDate(d: any, n: number, unit: string) {
  if (!(d instanceof Date)) throw new Error("dateAdd needs a date");
  const r = new Date(d);
  if (unit === "months") r.setMonth(r.getMonth() + n);
  else if (unit === "years") r.setFullYear(r.getFullYear() + n);
  else r.setTime(r.getTime() + n * (UNIT_MS[unit] ?? UNIT_MS.days));
  return r;
}

const FNS: Record<string, (...a: any[]) => any> = {
  if: (c, a, b) => (truthy(c) ? a : b),
  ifs: (...a) => { for (let i = 0; i + 1 < a.length; i += 2) if (truthy(a[i])) return a[i + 1]; return a.length % 2 ? a[a.length - 1] : null; },
  and: (...a) => a.every(truthy), or: (...a) => a.some(truthy), not: (a) => !truthy(a),
  empty: (a) => !truthy(a), length: (a) => (Array.isArray(a) ? a.length : str(a).length),
  concat: (...a) => (a.every(Array.isArray) ? a.flat() : a.map(str).join("")),
  join: (list, sep) => (Array.isArray(list) ? list.map(str).join(str(sep ?? ", ")) : str(list)),
  contains: (a, b) => (Array.isArray(a) ? a.map(str).includes(str(b)) : str(a).includes(str(b))),
  replace: (a, b, c) => str(a).replace(str(b), str(c)), replaceAll: (a, b, c) => str(a).split(str(b)).join(str(c)),
  lower: (a) => str(a).toLowerCase(), upper: (a) => str(a).toUpperCase(), trim: (a) => str(a).trim(),
  slice: (a, s, e) => str(a).slice(num(s), e === undefined ? undefined : num(e)),
  test: (a, re) => new RegExp(str(re)).test(str(a)),
  format: (a) => str(a), toNumber: (a) => (a instanceof Date ? a.getTime() : Number(a)),
  round: (a, d = 0) => { const m = 10 ** num(d); return Math.round(num(a) * m) / m; },
  floor: (a) => Math.floor(num(a)), ceil: (a) => Math.ceil(num(a)), abs: (a) => Math.abs(num(a)),
  sqrt: (a) => Math.sqrt(num(a)), pow: (a, b) => num(a) ** num(b),
  min: (...a) => Math.min(...a.flat().map(num)), max: (...a) => Math.max(...a.flat().map(num)),
  sum: (...a) => a.flat().reduce((s: number, x: any) => s + num(x), 0),
  mean: (...a) => { const l = a.flat(); return l.length ? l.reduce((s: number, x: any) => s + num(x), 0) / l.length : 0; },
  now: () => new Date(), today: () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; },
  dateAdd: (d, n, u = "days") => addDate(d, num(n), str(u)),
  dateSubtract: (d, n, u = "days") => addDate(d, -num(n), str(u)),
  dateBetween: (a, b, u = "days") => {
    if (!(a instanceof Date) || !(b instanceof Date)) return null;
    const unit = str(u);
    if (unit === "months") return (a.getFullYear() - b.getFullYear()) * 12 + a.getMonth() - b.getMonth();
    if (unit === "years") return a.getFullYear() - b.getFullYear();
    return Math.trunc((a.getTime() - b.getTime()) / (UNIT_MS[unit] ?? UNIT_MS.days));
  },
  formatDate: (d, f = "YYYY-MM-DD") => {
    if (!(d instanceof Date)) return "";
    const p = (n: number) => String(n).padStart(2, "0");
    const M = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    return str(f).replace("YYYY", String(d.getFullYear())).replace("MMM", M[d.getMonth()]).replace("MM", p(d.getMonth() + 1)).replace("DD", p(d.getDate()));
  },
  year: (d) => (d instanceof Date ? d.getFullYear() : null), month: (d) => (d instanceof Date ? d.getMonth() + 1 : null),
  day: (d) => (d instanceof Date ? d.getDay() : null), date: (d) => (d instanceof Date ? d.getDate() : null),
  parseDate: (s) => { const d = new Date(str(s)); return isNaN(d.getTime()) ? null : d; },
};

function evalNode(n: Node, getProp: (name: string) => any): any {
  switch (n.k) {
    case "lit": return n.v;
    case "un": { const a = evalNode(n.a, getProp); return n.op === "-" ? -num(a) : !truthy(a); }
    case "tern": return truthy(evalNode(n.c, getProp)) ? evalNode(n.a, getProp) : evalNode(n.b, getProp);
    case "bin": {
      if (n.op === "&&") return truthy(evalNode(n.a, getProp)) && truthy(evalNode(n.b, getProp));
      if (n.op === "||") return truthy(evalNode(n.a, getProp)) || truthy(evalNode(n.b, getProp));
      const a = evalNode(n.a, getProp), b = evalNode(n.b, getProp);
      switch (n.op) {
        case "+": return typeof a === "string" || typeof b === "string" ? str(a) + str(b) : num(a) + num(b);
        case "-": return num(a) - num(b);
        case "*": return num(a) * num(b);
        case "/": return num(b) === 0 ? null : num(a) / num(b);
        case "%": return num(a) % num(b);
        case "^": return num(a) ** num(b);
        case "==": return eq(a, b);
        case "!=": return !eq(a, b);
        case ">": return typeof a === "string" && typeof b === "string" ? a > b : num(a) > num(b);
        case "<": return typeof a === "string" && typeof b === "string" ? a < b : num(a) < num(b);
        case ">=": return num(a) >= num(b);
        case "<=": return num(a) <= num(b);
      }
      throw new Error(`Bad operator ${n.op}`);
    }
    case "call": {
      if (n.name === "prop") {
        const a = n.args[0];
        if (!a || a.k !== "lit") throw new Error('prop() needs a name, like prop("Price")');
        return getProp(String(a.v));
      }
      if (n.name === "if") {
        // lazy
        return truthy(evalNode(n.args[0], getProp)) ? evalNode(n.args[1], getProp) : n.args[2] ? evalNode(n.args[2], getProp) : null;
      }
      const fn = FNS[n.name];
      if (!fn) throw new Error(`Unknown function ${n.name}()`);
      return fn(...n.args.map((a) => evalNode(a, getProp)));
    }
  }
}

const cache = new Map<string, Node>();
export function evaluateFormula(src: string, getProp: (name: string) => any): any {
  if (!src.trim()) return null;
  let ast = cache.get(src);
  if (!ast) {
    ast = parse(src);
    if (cache.size > 500) cache.clear();
    cache.set(src, ast);
  }
  const v = evalNode(ast, getProp);
  if (typeof v === "number" && !Number.isFinite(v)) return null;
  if (typeof v === "number") return Math.round(v * 1e10) / 1e10;
  return v;
}

export function checkFormula(src: string): string | null {
  try { parse(src); return null; } catch (e) { return (e as Error).message; }
}

export const FORMULA_FUNCTIONS = Object.keys(FNS).concat("prop").sort();
