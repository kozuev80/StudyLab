"use strict";
// Shared by the browser and the optional Node validator.
const Format = (() => {
  function check(condition, field) {
    if (!condition) throw Error("Neplatný modul – " + field);
  }
  const text = (x) => typeof x === "string" && x.trim().length > 0;
  const id = (x) =>
    text(x) &&
    /^[a-z0-9][a-z0-9._-]{0,119}$/i.test(x) &&
    !(x in Object.prototype) &&
    x !== "prototype";
  const version = (x) =>
    text(x) && /^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){2}$/.test(x);
  const unique = (a) => new Set(a).size === a.length;
  const image = (x) =>
    typeof x === "string" &&
    /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+={0,2}$/.test(x);
  function newer(a, b) {
    const diff = a
      .split(".")
      .map((v, i) => Number(v) - Number(b.split(".")[i]));
    return (diff.find(Boolean) || 0) > 0;
  }
  function validate(m, binary = false) {
    check(
      m?.format === "studylab-module-1" &&
        id(m.id) &&
        version(m.version) &&
        text(m.name),
      "format, id, version nebo name",
    );
    for (const k of [
      "sources",
      "terms",
      "lessons",
      "diagrams",
      "sequences",
      "noteQuestions",
    ]) {
      if (m[k] === undefined) m[k] = [];
      check(Array.isArray(m[k]), k);
    }
    const ss = m.sources;
    check(
      unique(ss.map((s) => s.id)) && unique(ss.map((s) => s.name)),
      "duplicitní zdroj",
    );
    const page = (i, p) =>
      Number.isInteger(i) &&
      i >= 0 &&
      i < ss.length &&
      Number.isInteger(p) &&
      p >= 1 &&
      p <= ss[i].pages.length;
    const range = (i, a, b) => page(i, a) && page(i, b) && a <= b;
    for (const s of ss) {
      check(
        id(s.id) &&
          text(s.name) &&
          Array.isArray(s.pages) &&
          s.pages.length &&
          s.pages.every((p) => typeof p === "string"),
        "sources.pages",
      );
      if (s.headings !== undefined)
        check(
          Array.isArray(s.headings) &&
            s.headings.length === s.pages.length &&
            s.headings.every((v) => typeof v === "string"),
          "headings",
        );
      if (s.pageImages !== undefined)
        check(
          Array.isArray(s.pageImages) &&
            s.pageImages.length === s.pages.length &&
            s.pageImages.every(
              (x) =>
                x === null ||
                (binary ? Number.isSafeInteger(x) && x > 0 : image(x)),
            ),
          "pageImages",
        );
      check(
        s.pages.every((p, i) => text(p) || s.pageImages?.[i]),
        "prázdná strana " + s.name,
      );
    }
    function citation(c) {
      if (
        c.source !== undefined ||
        c.start !== undefined ||
        c.end !== undefined
      )
        check(
          range(
            ss.findIndex((s) => s.name === c.source),
            c.start,
            c.end ?? c.start,
          ),
          "odkaz " + c.source + " " + c.start,
        );
    }
    check(
      Array.isArray(m.cards) &&
        m.cards.length &&
        unique(m.cards.map((c) => c.id)),
      "cards nebo duplicitní ID",
    );
    for (const c of m.cards) {
      check(
        id(c.id) &&
          text(c.topic) &&
          text(c.q) &&
          text(c.a) &&
          (!c.kind || ["def", "page", "recall"].includes(c.kind)),
        "karta " + c.id,
      );
      citation(c);
      if (c.quiz !== undefined)
        check(
          Array.isArray(c.quiz) &&
            c.quiz.length === 4 &&
            c.quiz.every(
              (o) => text(o.a) && text(o.why) && typeof o.ok === "boolean",
            ) &&
            c.quiz.filter((o) => o.ok).length === 1 &&
            unique(c.quiz.map((o) => o.a.trim())),
          "ABCD " + c.id,
        );
    }
    if (m.examKinds !== undefined)
      check(
        Array.isArray(m.examKinds) &&
          m.cards.some((c) => m.examKinds.includes(c.kind)),
        "examKinds",
      );
    for (const l of m.lessons)
      check(text(l.t) && range(l.s, l.a, l.b), "lekce");
    for (const d of m.diagrams)
      check(
        text(d.q) && page(d.s, d.p) && ss[d.s].pageImages?.[d.p - 1],
        "diagram",
      );
    for (const t of m.terms) {
      check(text(t.t) && text(t.a), "pojem");
      citation(t);
    }
    for (const x of m.sequences) {
      check(
        text(x.q) &&
          text(x.why) &&
          Array.isArray(x.a) &&
          x.a.length >= 2 &&
          x.a.every(text) &&
          unique(x.a),
        "pořadí",
      );
      citation(x);
    }
    for (const q of m.noteQuestions)
      check(
        text(q.q) &&
          range(m.noteSource, q.start, q.end) &&
          Array.isArray(q.refs) &&
          q.refs.every((r) => range(r.s, r.a, r.b)),
        "vlastní otázka",
      );
    if (m.comparison)
      check(
        Array.isArray(m.comparison.links) &&
          m.comparison.links.every(
            (link) => Array.isArray(link) && page(...link),
          ),
        "porovnání",
      );
    return m;
  }
  async function parse(blob) {
    const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
    if (String.fromCharCode(...head.slice(0, 4)) !== "SLM1")
      return validate(JSON.parse(await blob.text()));
    const end = 8 + new DataView(head.buffer).getUint32(4, true);
    check(end <= blob.size, "délka hlavičky");
    const m = validate(JSON.parse(await blob.slice(8, end).text()), true);
    let at = end;
    for (const s of m.sources)
      if (s.pageImages)
        s.pageImages = s.pageImages.map((size) => {
          if (!size) return null;
          const start = at;
          at += size;
          return blob.slice(start, at, "image/webp");
        });
    check(at === blob.size, "délka obrazových dat");
    return m;
  }
  return { parse, id, version, newer, validate };
})();
if (typeof module !== "undefined") module.exports = Format;
