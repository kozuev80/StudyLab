"use strict";
const $ = (id) => document.getElementById(id),
  KEY = "studylab.v01";
let state = { modules: [], progress: {}, notes: {}, selected: "swi" },
  storageOK = true,
  storageBlocked = false;
try {
  const saved = localStorage.getItem(KEY);
  if (saved) {
    const v = JSON.parse(saved);
    state = validatedState(v);
  }
} catch (e) {
  storageOK = false;
  storageBlocked = true;
}
let studyPage = 0,
  sourceRecall = false,
  studyKind = "all",
  quizSource = "",
  notesFilter = "";
let view = "home",
  topic = "",
  queue = [],
  pos = 0,
  revealed = false,
  exam = false,
  examResults = [],
  sourceIndex = 0,
  page = 0,
  search = "",
  draft = "";
const nav = [
  ["home", "Přehled"],
  ["smart", "Inteligentní studium"],
  ["study", "Otázky a výpisky"],
  ["cards", "Kartičky"],
  ["review", "Opakování"],
  ["exam", "Zkouška"],
  ["lessons", "Osnova učiva"],
  ["notesQuestions", "Moje otázky"],
  ["quiz", "Test ABCD"],
  ["drill", "Doplňování"],
  ["match", "Přiřazování"],
  ["order", "Skládání"],
  ["draw", "Diagramy"],
  ["library", "Učivo a zdroje"],
  ["settings", "Nastavení"],
];
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const empty = { id: "", name: "Moje předměty", cards: [] };
let installed = [],
  current = null;
const all = () => [...installed, ...state.modules];
const mod = () => current || empty;
const locked = () => !state.modules.includes(mod());
const key = (c) => mod().id + ":" + c.id;
const pr = (c) => state.progress[key(c)] || { level: 0, due: 0, attempts: 0 };
const due = (c) => pr(c).due <= Date.now();
const topics = () => [...new Set(mod().cards.map((c) => c.topic))];
let snapshot;
try {
  snapshot = localStorage.getItem(KEY);
} catch {}
const save = () => {
  try {
    if (snapshot !== localStorage.getItem(KEY)) {
      storageOK = false;
      $("status").textContent =
        "Změna v jiném okně. Exportuj zálohu a obnov stránku.";
      return;
    }
    if (storageBlocked) throw Error("Původní data jsou chráněna");
    const serialized = JSON.stringify(state);
    localStorage.setItem(KEY, serialized);
    snapshot = serialized;
    storageOK = true;
    $("status").textContent = "· Pokrok uložen v zařízení";
  } catch (e) {
    storageOK = false;
    $("status").textContent = "· Ukládání není dostupné, stáhni zálohu.";
  }
};
function button(label, act, cls = "") {
  return `<button class="${cls}" data-act="${esc(act)}">${esc(label)}</button>`;
}
function title(k, t, d = "") {
  return `<div class="eyebrow">${esc(k)}</div><h1>${esc(t)}</h1><p class="muted">${esc(d)}</p>`;
}
function refresh() {
  $("modules").hidden = !current;
  $("modules").innerHTML = all()
    .map(
      (m) =>
        `<option value="${esc(m.id)}" ${m.id === mod().id ? "selected" : ""}>${esc(m.name)}</option>`,
    )
    .join("");
  $("nav").innerHTML = nav
    .filter(([v]) => available(v))
    .map(([v, t]) => button(t, "nav:" + v, view === v ? "active" : ""))
    .join("");
  render();
  const active = $("nav").querySelector(".active");
  if (active) {
    active.setAttribute("aria-current", "page");
    if (innerWidth <= 700)
      active.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  if (!storageOK)
    $("status").textContent = storageBlocked
      ? "· Původní lokální data nelze načíst; nejsou přepisována. Obnov platnou zálohu."
      : "· Lokální úložiště není dostupné. Použij zálohu.";
}
function go(v) {
  if (current && !available(v)) v = "home";
  studyPage = 0;
  studyKind = "all";
  sourceRecall = false;
  window.scrollTo(0, 0);
  if (!current) v = "settings";
  if (v === "quiz") {
    quizSource = "";
    quizStart();
  }
  if (["drill", "match", "order"].includes(v)) exerciseStart(v);
  view = v;
  topic = "";
  search = "";
  draft = "";
  if (v === "cards" || v === "review" || v === "exam") start(v);
  else refresh();
}
function start(v) {
  view = v;
  exam = v === "exam";
  queue = mod().cards.filter(
    (c) =>
      (!topic || c.topic === topic) &&
      (studyKind === "all" || c.kind === studyKind) &&
      (v !== "review" || due(c)),
  );
  if (v === "exam" && locked() && mod().examKinds)
    queue = queue.filter((c) => mod().examKinds.includes(c.kind));
  if (exam) queue = shuffle(queue).slice(0, 10);
  pos = 0;
  revealed = false;
  draft = "";
  examResults = [];
  refresh();
}
function shuffle(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function source(c) {
  return c.source
    ? `<p class="muted">Zdroj: ${esc(c.source)} · str. ${esc(c.start || 1)}–${esc(c.end || c.start || 1)}</p>${button("Otevřít zdroj", "source:" + c.id)}`
    : "";
}
function render() {
  clearPageURL();
  if (view === "smart") {
    renderSmart();
    return;
  }
  const m = mod(),
    cards = m.cards,
    n = cards.length,
    known = cards.filter((c) => pr(c).level >= 3).length,
    waiting = cards.filter(due).length,
    percent = n ? Math.round((known / n) * 100) : 0;
  let h = "";
  if (
    [
      "lessons",
      "notesQuestions",
      "quiz",
      "draw",
      "drill",
      "match",
      "order",
    ].includes(view)
  ) {
    renderExtra();
    return;
  }
  if (view === "home") {
    h =
      title(
        "Můj studijní prostor",
        m.name,
        "Uč se aktivně, sleduj pokrok a vrať se k tomu, co ještě neumíš.",
      ) +
      `<div class="grid"><div class="panel"><div class="stat">${n}</div><small>Otázek a vybavovacích úloh</small></div><div class="panel"><div class="stat">${waiting}</div><small>K opakování</small></div><div class="panel"><div class="stat">${percent}%</div><small>Sebehodnocení: umím</small></div></div><div class="panel"><h2>Pokračuj ve studiu</h2><div class="bar"><span style="width:${percent}%"></span></div>${m.sources?.length ? `<p class="muted">${mod().sources.length} dokumentů · ${mod().sources.reduce((a, s) => a + s.pages.length, 0)} stran</p>` : ""}<div class="actions">${button("Inteligentní lekce", "nav:smart", "primary") + button("Začít opakování", "nav:review")}${m.sources?.length ? button("Procházet celé učivo", "nav:lessons") : button("Otázky", "nav:study")}</div></div>${locked() && m.audit ? '<div class="panel"><h2>Stav auditu</h2><p>' + esc(m.audit) + "</p>" + button("Otevřít zkouškové otázky", "nav:notesQuestions") + "</div>" : ""}<h2>Studijní okruhy</h2><div class="panel">${topics()
        .map(
          (t) =>
            `<div class="topic"><div><b>${esc(t)}</b><br><small>${cards.filter((c) => c.topic === t).length} otázek</small></div>${button("Otevřít", "topic:" + t)}</div>`,
        )
        .join(
          "",
        )}</div>${m.notice ? '<p class="notice">' + esc(m.notice) + "</p>" : ""}`;
  } else if (view === "study") {
    const filtered = cards.filter(
      (c) =>
        (!topic || c.topic === topic) &&
        (studyKind === "all" || c.kind === studyKind),
    );
    studyPage = Math.max(
      0,
      Math.min(studyPage, Math.max(0, Math.ceil(filtered.length / 12) - 1)),
    );
    h =
      title(
        "Studium",
        topic || "Vyber si okruh",
        "Výpisky a otázky z konkrétních stran. Všechny původní stránky jsou v osnově učiva.",
      ) +
      `<select id="topic" aria-label="Studijní okruh"><option value="">Všechny okruhy</option>${topics()
        .map(
          (t) => `<option ${t === topic ? "selected" : ""}>${esc(t)}</option>`,
        )
        .join("")}</select>${
        cards.some((c) => c.kind)
          ? `<label for="studyKind">Typ učiva</label><select id="studyKind">${[
              ["all", "Vše"],
              ["def", "Pojmy a definice"],
              ["page", "Vybavování celých stran"],
              ["recall", "Otevřené otázky"],
            ]
              .map(
                ([v, t]) =>
                  `<option value="${v}" ${studyKind === v ? "selected" : ""}>${t}</option>`,
              )
              .join("")}</select>`
          : ""
      }<div class="actions">${button("Procvičit tento výběr", "practice", "primary")}</div><p class="muted">${filtered.length ? studyPage * 12 + 1 : 0}–${Math.min(filtered.length, (studyPage + 1) * 12)} z ${filtered.length}</p><div class="actions">${button("Předchozí", "studyPrev")}${button("Další", "studyNext")}</div>` +
      filtered
        .slice(studyPage * 12, (studyPage + 1) * 12)
        .map(
          (c) =>
            `<article class="panel"><div class="eyebrow">${esc(c.topic)}</div><h2>${esc(c.q)}</h2><div class="source">${esc(c.a)}</div>${c.raw ? '<p class="notice">Automaticky převzaté poznámky – ověř podle originálu.</p>' : ""}${source(c)}<label for="note-${esc(c.id)}">Moje poznámka</label><textarea id="note-${esc(c.id)}" data-note="${esc(c.id)}" placeholder="Vysvětli vlastními slovy…">${esc(state.notes[key(c)] || "")}</textarea></article>`,
        )
        .join("");
  } else if (["cards", "review", "exam"].includes(view)) {
    const c = queue[pos];
    h = title(
      exam
        ? "Simulace zkoušky"
        : view === "review"
          ? "Rozložené opakování"
          : "Active recall",
      exam
        ? "Zkouška nanečisto"
        : view === "review"
          ? "Dnešní opakování"
          : "Kartičky",
      exam
        ? "Otevřené otázky se sebehodnocením. Bez automatického posuzování textu."
        : "Nejdřív si odpověď vybav, až potom ji odhal.",
    );
    if (!c) {
      h += `<div class="panel"><h2>${queue.length ? "Hotovo!" : "Žádné otázky v tomto výběru"}</h2><p>${exam && queue.length ? `Sebehodnocení: ${examResults.filter((x) => x === 3).length} z ${queue.length} odpovědí označeno jako umím.` : "Další otázky najdeš ve studiu nebo kartičkách."}</p>${button("Zpět na přehled", "nav:home", "primary")}</div>`;
    } else {
      h += `<div class="panel"><div class="eyebrow">${esc(c.topic)} · ${pos + 1} / ${queue.length}</div><div class="bar"><span style="width:${(pos / queue.length) * 100}%"></span></div><p class="muted">${esc(c.source || "")} ${c.start ? "· str. " + esc(c.start) : ""} ${c.kind === "page" ? "· vybavování strany" : c.kind === "def" ? "· pojem ze zdroje" : ""}</p><div class="question source">${esc(c.q)}</div>${exam ? `<label for="draft">Tvoje odpověď</label><textarea id="draft" ${revealed ? "readonly" : ""}>${esc(draft)}</textarea>` : ""}${revealed ? `<div class="answer">${esc(c.a)}</div>${source(c)}<p class="muted">Jak dobře sis odpověď vybavil/a?</p><div class="actions">${button("Nevím", "rate:0")}${button("Váhám", "rate:1")}${button("Umím", "rate:3", "primary")}</div>` : button("Odhalit odpověď", "reveal", "primary")}</div>${button("Přeskočit", "skip")}`;
    }
  } else if (view === "library") {
    const ss = m.sources || [];
    sourceIndex = Math.max(0, Math.min(sourceIndex, ss.length - 1));
    const s = ss[sourceIndex];
    page = Math.max(0, Math.min(page, (s?.pages.length || 1) - 1));
    h = title(
      "Zdrojové materiály",
      "Učivo a zdroje",
      "Úplný obsah původních dokumentů: text, obrázky, diagramy a tabulky. Čísla stran odpovídají pořadí v PDF.",
    );
    if (!s) {
      h += "<p>Modul nemá zdrojové materiály.</p>";
    } else {
      const hits = search.trim()
        ? ss
            .flatMap((f, i) =>
              f.pages
                .map((p, j) => ({ p, i, j }))
                .filter((x) =>
                  x.p
                    .toLocaleLowerCase("cs")
                    .includes(search.toLocaleLowerCase("cs")),
                ),
            )
            .slice(0, 100)
        : [];
      h += `<label for="search">Vyhledat ve všech zdrojích</label><div class="actions"><input id="search" value="${esc(search)}" placeholder="Hledaný text"><button data-act="search">Hledat</button></div>${search ? `<div class="panel"><h3>Výsledky (max. 100)</h3>${hits.length ? hits.map((x) => `<div class="topic"><span>${esc(ss[x.i].name)} · str. ${x.j + 1}</span>${button("Otevřít", "page:" + x.i + ":" + x.j)}</div>`).join("") : "Nic nenalezeno."}</div>` : ""}<label for="sourceSelect">Dokument</label><select id="sourceSelect">${ss.map((f, i) => `<option value="${i}" ${i === sourceIndex ? "selected" : ""}>${esc(f.name)} (${f.pages.length})</option>`).join("")}</select><div class="actions">${button("← Předchozí", "prev")}<input id="pageNumber" type="number" min="1" max="${s.pages.length}" value="${page + 1}" aria-label="Strana" style="width:90px">${button("Další →", "next")}</div><article class="panel"><div class="eyebrow">Strana ${page + 1} / ${s.pages.length} · ${esc(s.kind || "zdroj")}</div><h2>${esc(s.headings?.[page] || s.name)}</h2>${sourceIndex === m.noteSource ? '<p class="notice">Vlastní vypracované otázky: původní znění, včetně případných nepřesností a pasáží označených jako obecné znalosti. Nejde o odborně ověřené řešení.</p>' : ""}<div class="actions">${button(state.readPages?.[m.id + ":" + sourceIndex + ":" + page] ? "✓ Prostudováno – zrušit" : "Označit jako prostudováno", "markPage")}${button(sourceRecall ? "Odhalit předlohu" : "Zkus si vybavit obsah", "recallPage", "primary")}</div>${sourceRecall ? '<p class="notice">Vybav si obsah strany a případně si schéma nakresli. Potom odhal původní předlohu a porovnej.</p>' : `${s.pageImages?.[page] ? `<img class="original" src="${esc(pageURL(s, page))}" alt="Původní strana ${page + 1}" loading="lazy"><p class="muted">Vykreslená původní stránka PDF. Obrazový obsah není automaticky přepisován.</p>` : ""}<details ${s.pageImages?.[page] ? "" : "open"}><summary>Strojově čitelný text (pro čtení a kopírování)</summary><div class="source">${esc(s.pages[page] || "Na této straně nebyl nalezen strojově čitelný text. Použij původní předlohu.")}</div></details>`}<div class="actions">${button("← Předchozí", "prev")}${button("Další →", "next")}${button("Zpět na osnovu", "nav:lessons")}</div></article>`;
    }
  } else {
    h =
      title(
        "Správa aplikace",
        "Nastavení a moduly",
        "Data zůstávají na tomto zařízení. Pravidelně exportuj zálohu.",
      ) +
      `<div class="panel"><h2>Další předmět</h2><p>Vytvoř vlastní modul s první otázkou nebo importuj soubor .json či .slm.</p><label for="newName">Název předmětu</label><input id="newName"><label for="newTopic">Studijní okruh</label><input id="newTopic" value="Základy"><label for="newQ">Otázka</label><input id="newQ"><label for="newA">Odpověď</label><textarea id="newA"></textarea><div class="actions">${button("Vytvořit předmět", "create", "primary")}${button("Import modulu", "importModule")}${button("Stáhnout šablonu", "template")}</div></div><div class="panel"><h2>Zálohování</h2><p>Export zahrnuje vlastní moduly, pokrok, označené stránky a poznámky. Starší statistiky a poznámky zůstávají v záloze; nový zdrojový obsah má vlastní identifikátory. Instalované balíčky uchovej samostatně. Po obnově je znovu importuj pod stejným ID.</p><div class="actions">${button("Export zálohy", "backup", "primary")}${button("Obnovit zálohu", "restore")}</div><input hidden type="file" id="file" ><p id="message" role="status"></p></div><div class="panel"><h2>Správa vybraného předmětu</h2><p>${esc(m.name)} · ${m.cards.length} otázek</p>${locked() ? '<p class="muted">Instalovaný balíček je chráněný proti změnám.</p>' : `<label for="renameModule">Nový název</label><input id="renameModule" value="${esc(m.name)}"><div class="actions"><button data-release="rename">Přejmenovat</button><button data-release="exportModule">Exportovat tento předmět</button></div><p class="muted">Export předmětu neobsahuje pokrok. Pro jeho přenos použij úplnou zálohu.</p>`}<p id="moduleMessage" role="status"></p></div><div class="panel"><h2>Přidat otázku do vlastního modulu</h2><p>Vyber vlastní předmět v horní nabídce.</p>${locked() ? "<small>Instalovaný balíček je v této verzi pouze pro čtení.</small>" : `<label for="addTopic">Okruh</label><input id="addTopic"><label for="addQ">Otázka</label><input id="addQ"><label for="addA">Odpověď</label><textarea id="addA"></textarea>${button("Přidat otázku", "add", "primary")}`}</div>`;
  }
  $("main").innerHTML = h;
}
function download(o, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(o, null, 2)], { type: "application/json" }),
  );
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  const url = a.href;
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function valid(m) {
  return (
    m &&
    typeof m.id === "string" &&
    !(m.id in Object.prototype) &&
    m.id !== "prototype" &&
    !m.id.includes(":") &&
    m.id.trim() &&
    typeof m.name === "string" &&
    m.name.trim() &&
    Array.isArray(m.cards) &&
    m.cards.length &&
    m.cards.every(
      (c) =>
        c &&
        ["id", "topic", "q", "a"].every(
          (k) => typeof c[k] === "string" && c[k].trim(),
        ),
    ) &&
    m.cards.every(
      (c) =>
        !c.quiz ||
        (Array.isArray(c.quiz) &&
          c.quiz.length === 4 &&
          c.quiz.every(
            (o) =>
              o &&
              typeof o.a === "string" &&
              typeof o.why === "string" &&
              typeof o.ok === "boolean",
          ) &&
          c.quiz.filter((o) => o.ok).length === 1),
    ) &&
    new Set(m.cards.map((c) => c.id)).size === m.cards.length &&
    (!m.sources ||
      (Array.isArray(m.sources) &&
        m.sources.every(
          (s) =>
            s &&
            typeof s.name === "string" &&
            Array.isArray(s.pages) &&
            s.pages.every((p) => typeof p === "string") &&
            (!s.pageImages ||
              (Array.isArray(s.pageImages) &&
                s.pageImages.every(
                  (p) =>
                    typeof p === "string" &&
                    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(
                      p,
                    ),
                ))) &&
            (!s.headings ||
              (Array.isArray(s.headings) &&
                s.headings.every((p) => typeof p === "string"))),
        )))
  );
}
function validatedState(o) {
  const record = (x) =>
    x !== null &&
    typeof x === "object" &&
    !Array.isArray(x) &&
    Object.getPrototypeOf(x) === Object.prototype;
  const int = (x, max = Number.MAX_SAFE_INTEGER) =>
    Number.isSafeInteger(x) && x >= 0 && x <= max;
  const map = (name, check, required = false) => {
    const x = o[name];
    if (x === undefined && !required) return {};
    if (
      !record(x) ||
      !Object.entries(x).every(
        ([k, v]) =>
          !["__proto__", "constructor", "prototype"].includes(k) && check(v),
      )
    )
      throw Error("Neplatná data: " + name);
    return x;
  };
  if (
    !record(o) ||
    !Array.isArray(o.modules) ||
    !o.modules.every(valid) ||
    o.modules.some((m) => m.id === "swi") ||
    new Set(o.modules.map((m) => m.id)).size !== o.modules.length
  )
    throw Error("Neplatné moduly");
  const counters = (x, names) => record(x) && names.every((n) => int(x[n]));
  return {
    modules: o.modules,
    selected:
      typeof o.selected === "string" && o.selected.length > 0
        ? o.selected
        : "swi",
    progress: map(
      "progress",
      (v) => record(v) && int(v.level, 5) && int(v.due) && int(v.attempts),
      true,
    ),
    notes: map("notes", (v) => typeof v === "string", true),
    quizStats: map("quizStats", (v) => counters(v, ["right", "wrong"])),
    readPages: map("readPages", (v) => typeof v === "boolean"),
    smartStats: map(
      "smartStats",
      (v) =>
        counters(v, ["right", "partial", "wrong"]) &&
        [0, 1, 3].includes(v.last) &&
        int(v.at),
    ),
    smartDays: map("smartDays", (v) => int(v)),
    smartPlans: map(
      "smartPlans",
      (v) =>
        record(v) &&
        int(v.daily, 200) &&
        v.daily >= 1 &&
        typeof v.date === "string" &&
        (v.date === "" ||
          (/^\d{4}-\d{2}-\d{2}$/.test(v.date) &&
            Number.isFinite(Date.parse(v.date)))),
    ),
  };
}
function recordReview(c, r, now = Date.now()) {
  const p = pr(c),
    level =
      r === 3
        ? Math.min(5, p.level + 1)
        : r === 1
          ? Math.max(0, p.level - 1)
          : 0;
  const delay =
    r === 0
      ? 600000
      : r === 1
        ? 86400000
        : [0, 1, 3, 7, 14, 30][level] * 86400000;
  state.progress[key(c)] = {
    level,
    due: now + delay,
    attempts: p.attempts + 1,
  };
}
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function msg(t) {
  $("message").textContent = t;
}
let importMode = "";
document.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const a = b.dataset.act;
  if (a.startsWith("nav:")) return go(a.slice(4));
  if (a.startsWith("topic:")) {
    studyPage = 0;
    studyKind = "all";
    view = "study";
    topic = a.slice(6);
    return refresh();
  }
  if (a === "studyPrev" || a === "studyNext") {
    studyPage += a === "studyNext" ? 1 : -1;
    window.scrollTo(0, 0);
    return render();
  }
  if (a === "practice") return start("cards");
  if (a === "reveal") {
    revealed = true;
    return render();
  }
  if (a === "skip") {
    if (exam) examResults.push(0);
    pos++;
    revealed = false;
    draft = "";
    return render();
  }
  if (a.startsWith("rate:")) {
    const c = queue[pos],
      r = Number(a.slice(5));
    if (!c || !revealed || ![0, 1, 3].includes(r)) return;
    recordReview(c, r);
    if (exam) examResults.push(r);
    save();
    pos++;
    revealed = false;
    draft = "";
    return render();
  }
  if (a.startsWith("source:")) {
    sourceRecall = false;
    const c = mod().cards.find((c) => c.id === a.slice(7));
    sourceIndex = (mod().sources || []).findIndex((s) => s.name === c.source);
    if (sourceIndex < 0) sourceIndex = 0;
    page = Math.max(
      0,
      Math.min(
        (mod().sources?.[sourceIndex]?.pages.length || 1) - 1,
        (c.start || 1) - 1,
      ),
    );
    view = "library";
    search = "";
    return refresh();
  }
  if (a.startsWith("page:")) {
    sourceRecall = false;
    [, sourceIndex, page] = a.split(":").map(Number);
    search = "";
    view = "library";
    return refresh();
  }
  if (a === "prev" || a === "next") {
    sourceRecall = false;
    page = Math.max(
      0,
      Math.min(
        mod().sources[sourceIndex].pages.length - 1,
        page + (a === "next" ? 1 : -1),
      ),
    );
    return render();
  }
  if (a === "notesSearch") {
    notesFilter = $("notesFilter").value.trim();
    return renderExtra();
  }
  if (a === "markPage") {
    state.readPages ??= {};
    const k = mod().id + ":" + sourceIndex + ":" + page;
    if (state.readPages[k]) delete state.readPages[k];
    else state.readPages[k] = true;
    save();
    return render();
  }
  if (a === "recallPage") {
    sourceRecall = !sourceRecall;
    return render();
  }
  if (a === "search") {
    search = $("search").value.trim();
    return render();
  }
  if (a === "backup")
    return download(
      { format: "studylab-backup-1", ...state, packages: records },
      "studylab-zaloha.json",
    );
  if (a === "template")
    return download(
      {
        format: "studylab-module-1",
        version: "1.0.0",
        id: "novy-predmet",
        name: "Nový předmět",
        cards: [{ id: "1", topic: "Základy", q: "Otázka", a: "Odpověď" }],
      },
      "studylab-modul.json",
    );
  if (a === "importModule" || a === "restore") {
    importMode = a;
    $("file").click();
    return;
  }
  if (a === "create" || a === "add") {
    const prefix = a === "create" ? "new" : "add",
      c = {
        id: uid(),
        topic: $(prefix + "Topic").value.trim(),
        q: $(prefix + "Q").value.trim(),
        a: $(prefix + "A").value.trim(),
      };
    if (
      !c.topic ||
      !c.q ||
      !c.a ||
      (a === "create" && !$("newName").value.trim())
    )
      return msg("Vyplň všechny údaje.");
    if (a === "create") {
      const m = { id: uid(), name: $("newName").value.trim(), cards: [c] };
      state.modules.push(m);
      setCurrent(m);
      paint();
      sourceIndex = 0;
      page = 0;
    } else if (!locked()) mod().cards.push(c);
    save();
    refresh();
    return msg(storageOK ? "Uloženo." : "Zápis selhal. Exportuj zálohu.");
  }
});
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.id === "draft") draft = t.value;
  if (t.id === "smartDraft") smart.draft = t.value;
  if (t.dataset.note) {
    state.notes[mod().id + ":" + t.dataset.note] = t.value;
    save();
  }
});
document.addEventListener("change", async (e) => {
  const t = e.target;
  if (t.id === "modules")
    return run(() => selectModule(t.value)).catch(reportError);
  if (t.id === "topic") {
    topic = t.value;
    studyPage = 0;
    render();
  }
  if (t.id === "studyKind") {
    studyKind = t.value;
    studyPage = 0;
    render();
  }
  if (t.id === "quizSource") {
    quizSource = t.value;
    quizStart();
    renderExtra();
  }
  if (t.id === "sourceSelect") {
    sourceRecall = false;
    sourceIndex = Number(t.value);
    page = 0;
    render();
  }
  if (t.id === "pageNumber") {
    sourceRecall = false;
    page = Math.max(
      0,
      Math.min(
        mod().sources[sourceIndex].pages.length - 1,
        (Number(t.value) || 1) - 1,
      ),
    );
    render();
  }
  if (t.id === "file" && t.files[0]) {
    try {
      if (importMode === "importModule") await importPackage(t.files[0]);
      else
        await run(async () =>
          restoreBackup(JSON.parse(await t.files[0].text())),
        );
    } catch (err) {
      reportError(err);
    } finally {
      t.value = "";
    }
  }
});
document.addEventListener("keydown", (e) => {
  if (e.target.id === "search" && e.key === "Enter") {
    search = e.target.value.trim();
    render();
  }
  if (e.target.id === "termInput" && e.key === "Enter" && exAnswer === null) {
    e.preventDefault();
    document.querySelector("[data-ex=check]")?.click();
  }
});
let quiz = [],
  qi = 0,
  qa = null,
  score = 0,
  drawIndex = 0,
  drawing = false;

function quizStart() {
  const pool = mod().cards.filter(
    (c) =>
      (!quizSource || c.source === quizSource) &&
      Array.isArray(c.quiz) &&
      c.quiz.length === 4 &&
      c.quiz.filter((o) => o.ok === true).length === 1,
  );
  quiz = shuffle(pool)
    .sort((a, b) => {
      let stats = state.quizStats || {};
      let risk = (c) => {
        let s = stats[key(c)] || {};
        return (s.wrong || 0) - (s.right || 0);
      };
      return risk(b) - risk(a);
    })
    .slice(0, 12)
    .map((c) => ({ c, opts: shuffle(c.quiz) }));
  qi = 0;
  qa = null;
  score = 0;
}
function renderExtra() {
  clearPageURL();
  if (["drill", "match", "order"].includes(view)) {
    renderExercise();
    return;
  }
  let h = "";
  if (view === "lessons") {
    h = title(
      "Studijní plán",
      "Kompletní osnova učiva",
      "Všechny dodané strany jsou zařazeny. Pořadí kapitol a snímků odpovídá zdrojům.",
    );
    if (!mod().sources?.length) h += "<p>Modul nemá zdroje.</p>";
    else {
      const total = mod().sources.reduce((a, s) => a + s.pages.length, 0),
        done = mod().sources.reduce(
          (a, s, i) =>
            a +
            s.pages.filter(
              (_, p) => state.readPages?.[mod().id + ":" + i + ":" + p],
            ).length,
          0,
        );
      h += `<div class="panel"><div class="grid"><div><div class="stat">${mod().sources.length}</div><small>Dokumentů</small></div><div><div class="stat">${total}</div><small>Zdrojových stran</small></div><div><div class="stat">${done}</div><small>Prostudováno</small></div></div><div class="bar"><span style="width:${(100 * done) / total}%"></span></div><p class="notice">Úplnost zdrojových stran není totéž co odborné ověření každého tvrzení. Text není doplňován z internetu. Rozdíly mezi materiály jsou ponechány.</p>${comparison(mod())}</div>`;
      h += mod()
        .sources.map((s, i) => {
          const count = s.pages.filter(
            (_, p) => state.readPages?.[mod().id + ":" + i + ":" + p],
          ).length;
          return `<section class="panel"><div class="eyebrow">${esc(s.kind)} · ${s.pages.length} stran</div><h3>${esc(s.name)}</h3><div class="bar"><span style="width:${(100 * count) / s.pages.length}%"></span></div><p class="muted">${count} / ${s.pages.length} prostudováno</p>${lessonsFor(
            s,
            i,
          )
            .map(
              (l) =>
                `<div class="topic"><div><b>${esc(l.t)}</b><br><small>Str. ${l.a}–${l.b}</small></div>${button("Otevřít", "page:" + i + ":" + (l.a - 1))}</div>`,
            )
            .join("")}</section>`;
        })
        .join("");
    }
  }
  if (view === "notesQuestions") {
    h = title(
      "Vlastní studijní materiály",
      "Moje vypracované otázky",
      "Otázky převzaté doslovně z vlastního dokumentu. Odpovědi nejsou automaticky hodnoceny ani vydávány za ověřenou odbornou správnost.",
    );
    if (!locked() || !mod().noteQuestions?.length)
      h += "<p>Modul nemá vlastní otázky.</p>";
    else
      h +=
        `<p class="notice">${mod().noteQuestions.length} otázek po rozdělení spojených nadpisů. U každé najdeš tematicky přiřazené primární zdroje. Stav „podklad k revizi“ neznamená ověřenou odpověď.</p><label for="notesFilter">Hledat otázku</label><input id="notesFilter" value="${esc(notesFilter)}" placeholder="Např. architektura"><div class="actions">${button("Hledat", "notesSearch")}${button("Otevřít celý dokument", "page:" + mod().noteSource + ":0")}</div>` +
        mod()
          .noteQuestions.filter((q) =>
            q.q
              .toLocaleLowerCase("cs")
              .includes(notesFilter.toLocaleLowerCase("cs")),
          )
          .map(
            (q) =>
              `<div class="panel"><h3>${esc(q.q)}</h3><p class="muted">${esc(mod().sources[mod().noteSource].name)} · str. ${q.start}–${q.end}</p><p><strong>${esc(q.status)}</strong> · ${esc(q.note)}</p>${q.answer06 ? `<details><summary>Zdrojová odpověď ke zkoušce · ${esc(q.theme06)}</summary><p>${esc(q.answer06)}</p></details>` : ""}<details><summary>Podklady z přednášek a skript</summary>${q.refs.map((r) => `<div class="panel"><p><strong>${esc(mod().sources[r.s].name)} · str. ${r.a}–${r.b}</strong></p>${Array.from({ length: r.b - r.a + 1 }, (_, j) => `<details><summary>Strana ${r.a + j}</summary><div class="source">${esc(mod().sources[r.s].pages[r.a + j - 1] || "Obrazová strana – otevři originál.")}</div>${button("Zobrazit originál", "page:" + r.s + ":" + (r.a + j - 1))}</details>`).join("")}</div>`).join("")}</details>${button("Porovnat s původní stranou", "page:" + mod().noteSource + ":" + (q.start - 1))}</div>`,
          )
          .join("");
  }

  if (view === "quiz") {
    h = title(
      "Rozpoznávání znalostí",
      "Test s výběrem odpovědi",
      "Vyber správnou možnost podle uvedeného zdroje. Po odpovědi uvidíš zdrojové vysvětlení všech možností.",
    );
    let x = quiz[qi];
    const quizDocs = [
      ...new Set(
        mod()
          .cards.filter((c) => c.quiz)
          .map((c) => c.source || ""),
      ),
    ].filter(Boolean);
    if (quizDocs.length)
      h += `<label for="quizSource">Zdroj testu (změna spustí nový test)</label><select id="quizSource"><option value="">Všechny přednášky</option>${quizDocs.map((s) => `<option value="${esc(s)}" ${quizSource === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select>`;
    if (!quiz.length)
      h +=
        "<p>Pro tento modul zatím nejsou připravené vysvětlované ABCD otázky.</p>";
    else if (!x)
      h += `<div class="panel"><h2>Výsledek: ${score} / ${quiz.length}</h2>${button("Nový test", "quizRestart", "primary")}</div>`;
    else
      h += `<div class="panel"><div class="eyebrow">${qi + 1} / ${quiz.length}</div><p class="muted">Podle: ${esc(x.c.source)} · str. ${esc(x.c.start)}</p><h2 class="source">${esc(x.c.q)}</h2>${x.opts.map((o, i) => `<button class="choice ${qa !== null && o.ok ? "correct" : qa === i ? "wrong" : ""}" data-extra="choose:${i}" ${qa !== null ? "disabled" : ""}>${String.fromCharCode(65 + i)}. ${esc(o.a)}</button>`).join("")}${qa !== null ? `<h3>${x.opts[qa].ok ? "Správně!" : "Nesprávně – správná možnost je zeleně."}</h3><div class="feedback">${x.opts.map((o, i) => `<p><b>${String.fromCharCode(65 + i)}. ${o.ok ? "Správně" : "Nesprávně"}${i === qa ? " · tvoje volba" : ""}</b><br>${esc(o.why)}</p>`).join("")}</div>${source(x.c)}<div class="actions"><button data-extra="nextQuiz" class="primary">Další</button></div>` : ""}</div>`;
  }
  if (view === "draw") {
    let diagrams = mod().diagrams || [],
      d = diagrams[drawIndex];
    h = title(
      "Vizuální vybavování",
      "Kreslení diagramů",
      "Nakresli schéma zpaměti, potom ho porovnej s originální předlohou.",
    );
    if (!d) h += "<p>Modul nemá diagramy.</p>";
    else
      h += `<div class="panel"><label for="diagramSelect">Úloha</label><select id="diagramSelect">${diagrams.map((x, i) => `<option value="${i}" ${i === drawIndex ? "selected" : ""}>${esc(x.q)}</option>`).join("")}</select><h2>${esc(d.q)}</h2><canvas id="sketch" width="900" height="500" aria-label="Kreslicí plocha"></canvas><div class="actions"><button data-extra="clearDraw">Vymazat</button><button data-extra="saveDraw">Uložit kresbu PNG</button></div><details><summary>Ukázat originální předlohu (${esc(mod().sources[d.s].name)} · str. ${d.p})</summary><img class="original" src="${esc(pageURL(mod().sources[d.s], d.p - 1))}" alt="Původní předloha ze zdroje" loading="lazy"></details></div>`;
  }
  $("main").innerHTML = h;
  let cv = $("sketch");
  if (cv) {
    let ctx = cv.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = "#007c58";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    const pt = (e) => {
      let r = cv.getBoundingClientRect();
      return [
        ((e.clientX - r.left) * cv.width) / r.width,
        ((e.clientY - r.top) * cv.height) / r.height,
      ];
    };
    cv.onpointerdown = (e) => {
      drawing = true;
      try {
        cv.setPointerCapture(e.pointerId);
      } catch {}
      ctx.beginPath();
      ctx.moveTo(...pt(e));
    };
    cv.onpointermove = (e) => {
      if (drawing) {
        ctx.lineTo(...pt(e));
        ctx.stroke();
      }
    };
    cv.onpointerup =
      cv.onpointercancel =
      cv.onlostpointercapture =
        () => (drawing = false);
  }
}

document.addEventListener("click", (e) => {
  let b = e.target.closest("[data-extra]");
  if (b) {
    let a = b.dataset.extra;
    if (a.startsWith("choose:") && qa === null) {
      qa = Number(a.split(":")[1]);
      if (quiz[qi].opts[qa].ok) score++;
      state.quizStats ??= {};
      let k = key(quiz[qi].c),
        s = (state.quizStats[k] ??= { right: 0, wrong: 0 });
      s[quiz[qi].opts[qa].ok ? "right" : "wrong"]++;
      recordReview(quiz[qi].c, quiz[qi].opts[qa].ok ? 3 : 0);
      save();
      renderExtra();
    }
    if (a === "nextQuiz") {
      qi++;
      qa = null;
      renderExtra();
      window.scrollTo(0, 0);
      $("main").querySelector("h2")?.focus();
    }
    if (a === "clearDraw") {
      if (confirm("Vymazat kresbu?")) renderExtra();
    }
    if (a === "saveDraw") {
      let link = document.createElement("a");
      link.download = "studylab-diagram.png";
      link.href = $("sketch").toDataURL();
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  }
  let act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "quizRestart") {
    quizStart();
    renderExtra();
  }
});

document.addEventListener("change", (e) => {
  if (e.target.id === "diagramSelect") {
    drawIndex = Number(e.target.value);
    renderExtra();
  }
});

let exItems = [],
  exPos = 0,
  exAnswer = null,
  exScore = 0,
  exChoices = [],
  exSequence = [];

function otherTerms(x) {
  const seen = new Set([x.t.toLocaleLowerCase("cs")]);
  return shuffle(mod().terms)
    .filter((t) => {
      const k = t.t.toLocaleLowerCase("cs");
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 3);
}
function exerciseStart(v) {
  exPos = 0;
  exAnswer = null;
  exScore = 0;
  exSequence = [];
  exItems =
    v === "order" ? shuffle(mod().sequences || []) : shuffle(mod().terms || []);
  exChoices =
    v === "order" && exItems.length
      ? shuffle(exItems[0].a)
      : v === "match" && exItems.length
        ? shuffle([exItems[0], ...otherTerms(exItems[0])])
        : [];
}
function nextExercise() {
  exPos++;
  exAnswer = null;
  exSequence = [];
  let x = exItems[exPos];
  exChoices = !x
    ? []
    : view === "order"
      ? shuffle(x.a)
      : view === "match"
        ? shuffle([x, ...otherTerms(x)])
        : [];
  renderExercise();
}
const norm = (s) =>
  s
    .trim()
    .toLocaleLowerCase("cs")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
function renderExercise() {
  let x = exItems[exPos],
    h = title(
      "Aktivní vybavování",
      view === "drill"
        ? "Doplňování pojmů"
        : view === "match"
          ? "Přiřazování pojmů"
          : "Sestav správné pořadí",
      "Nejdřív odpověz bez nápovědy, potom zkontroluj výsledek.",
    );
  if (!x) {
    h += `<div class="panel"><h2>${exItems.length ? "Výsledek: " + exScore + " / " + exItems.length : "Pro tento modul zatím nejsou připravené úlohy."}</h2><button data-ex="restart">Začít znovu</button></div>`;
  } else {
    h += `<div class="panel"><small>${exPos + 1} / ${exItems.length}</small><p class="muted">Podle: ${esc(x.source || "")} · str. ${esc(x.start || 1)}${x.end ? "–" + esc(x.end) : ""}</p><h2>${esc(view === "order" ? x.q : x.a)}</h2>`;
    if (view === "drill")
      h += `<input id="termInput" aria-label="Odborný pojem" placeholder="Napiš termín přesně podle zdroje" ${exAnswer !== null ? "disabled" : ""} value="${esc(exAnswer?.value || "")}"><button data-ex="check" ${exAnswer !== null ? "disabled" : ""}>Zkontrolovat</button>`;
    if (view === "match")
      h += exChoices
        .map(
          (t, i) =>
            `<button class="choice ${exAnswer !== null && t.t === x.t ? "correct" : exAnswer?.value === t.t ? "wrong" : ""}" data-ex="pick:${i}" ${exAnswer !== null ? "disabled" : ""}>${esc(t.t)}</button>`,
        )
        .join("");
    if (view === "order")
      h += `<ol>${exSequence.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>${exChoices.map((t, i) => `<button class="choice" data-ex="order:${i}" ${exSequence.includes(t) || exAnswer !== null ? "disabled" : ""}>${esc(t)}</button>`).join("")}<div class="actions"><button data-ex="undo" ${exAnswer !== null ? "disabled" : ""}>Vrátit poslední</button><button data-ex="verify" ${exSequence.length !== x.a.length || exAnswer !== null ? "disabled" : ""}>Zkontrolovat pořadí</button></div>`;
    if (exAnswer !== null)
      h += `<div class="feedback"><h3>${exAnswer.ok ? "Správně!" : "Ještě procvičit"}</h3><p>Správná odpověď: ${esc(view === "order" ? x.a.join(" → ") : x.t)}</p><p>${esc(view === "order" ? x.why : x.a)}</p><p class="muted">${esc(x.source || "")} · str. ${esc(x.start || 1)}${x.end ? "–" + esc(x.end) : ""}</p></div><button class="primary" data-ex="next">Další</button>`;
    h += "</div>";
  }
  $("main").innerHTML = h;
}
function markExercise(ok, value) {
  exAnswer = { ok, value };
  if (ok) exScore++;
  renderExercise();
}

document.addEventListener("click", (e) => {
  let a = e.target.closest("[data-ex]")?.dataset.ex;
  if (!a) return;
  let x = exItems[exPos];
  if (a === "restart") {
    exerciseStart(view);
    return renderExercise();
  }
  if (a === "next") {
    nextExercise();
    window.scrollTo(0, 0);
    return;
  }
  if (!x || exAnswer !== null) return;
  if (a === "check") {
    let v = $("termInput").value;
    return markExercise(norm(v) === norm(x.t), v);
  }
  if (a.startsWith("pick:")) {
    let t = exChoices[Number(a.split(":")[1])].t;
    return markExercise(t === x.t, t);
  }
  if (a.startsWith("order:")) {
    let t = exChoices[Number(a.split(":")[1])];
    if (!exSequence.includes(t)) exSequence.push(t);
    return renderExercise();
  }
  if (a === "undo") {
    exSequence.pop();
    return renderExercise();
  }
  if (a === "verify" && exSequence.length === x.a.length)
    return markExercise(
      exSequence.every((t, i) => t === x.a[i]),
      "",
    );
});

// StudyLab 0.17: local adaptive study, no new subject content.
let smart = {
  items: [],
  i: 0,
  shown: false,
  choice: null,
  opts: [],
  results: [],
  active: false,
  module: "",
  filter: "",
  count: 12,
};
const dayMs = 86400000;
function smartData(c) {
  const k = key(c),
    p = pr(c),
    q = state.quizStats?.[k] || {},
    r = state.smartStats?.[k] || {};
  return {
    p,
    q,
    r,
    seen: (p.attempts || 0) + (q.right || 0) + (q.wrong || 0) > 0,
  };
}
function priority(c, now = Date.now()) {
  let { p, q, r, seen } = smartData(c);
  return (
    (seen && p.due <= now ? 40 : 0) +
    (r.last === 0 ? 35 : r.last === 1 ? 20 : 0) +
    Math.min(25, Math.max(0, (q.wrong || 0) - (q.right || 0)) * 5) +
    (!seen ? 15 : 0) +
    (p.level < 2 && seen ? 10 : 0) -
    (p.due > now ? 35 : 0)
  );
}
function smartPool() {
  return mod().cards.filter((c) => !smart.filter || c.topic === smart.filter);
}
function smartPick(pool, n) {
  let sorted = shuffle(pool).sort((a, b) => priority(b) - priority(a)),
    out = [],
    last = "";
  while (sorted.length && out.length < n) {
    let i = sorted.findIndex((c, j) => j < 8 && c.topic !== last);
    if (i < 0) i = 0;
    if (out.length % 2 === 1) {
      let j = sorted.findIndex(
        (c, j) =>
          j < Math.max(8, Math.ceil(sorted.length / 5)) &&
          Array.isArray(c.quiz) &&
          c.quiz.length === 4 &&
          c.quiz.filter((o) => o.ok === true).length === 1,
      );
      if (j >= 0) i = j;
    }
    let c = sorted.splice(i, 1)[0];
    out.push(c);
    last = c.topic;
  }
  return out;
}
function smartPrepare() {
  smart.draft = "";
  smart.shown = false;
  smart.choice = null;
  let c = smart.items[smart.i];
  smart.opts =
    c &&
    smart.i % 2 === 1 &&
    Array.isArray(c.quiz) &&
    c.quiz.length === 4 &&
    c.quiz.filter((o) => o.ok === true).length === 1
      ? shuffle(c.quiz)
      : [];
}
function smartStart() {
  smart.items = smartPick(smartPool(), smart.count);
  smart.i = 0;
  smart.results = [];
  smart.active = true;
  smart.module = mod().id;
  smartPrepare();
  renderSmart();
}
function smartRate(r) {
  let c = smart.items[smart.i];
  if (!c || !smart.shown || smart.results.some((x) => x.id === c.id)) return;
  if (![0, 1, 3].includes(r)) return;
  recordReview(c, r);
  state.smartStats ??= {};
  let s = (state.smartStats[key(c)] ??= { right: 0, partial: 0, wrong: 0 });
  s[r === 3 ? "right" : r === 1 ? "partial" : "wrong"]++;
  s.last = r;
  s.at = Date.now();
  smart.results.push({
    id: c.id,
    r,
    mode: smart.opts.length ? "ABCD" : "Vybavování",
  });
  state.smartDays ??= {};
  let d = localDay();
  let day = (state.smartDays[mod().id + ":" + d] ??= 0);
  state.smartDays[mod().id + ":" + d] = day + 1;
  save();
  smart.i++;
  smartPrepare();
  renderSmart();
  window.scrollTo(0, 0);
}
function localDay(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function smartPlan() {
  state.smartPlans ??= {};
  return state.smartPlans[mod().id] || { date: "", daily: 20 };
}
function smartDashboard() {
  let cards = mod().cards,
    seen = cards.filter((c) => smartData(c).seen),
    weak = seen.filter((c) => {
      let { p, q, r } = smartData(c);
      return (
        r.last === 0 ||
        r.last === 1 ||
        (q.wrong || 0) > (q.right || 0) ||
        (p.attempts > 0 && p.level < 2)
      );
    }),
    dueNow = seen.filter((c) => pr(c).due <= Date.now()),
    plan = smartPlan(),
    today = state.smartDays?.[mod().id + ":" + localDay()] || 0;
  let days = plan.date
    ? Math.max(
        0,
        Math.round(
          (Date.parse(plan.date + "T12:00:00") -
            Date.parse(localDay() + "T12:00:00")) /
            dayMs,
        ),
      )
    : null;
  let pending = cards.length - seen.length;
  let target =
    days === null
      ? plan.daily
      : Math.max(plan.daily, Math.ceil(pending / Math.max(1, days)));
  return `<div class="grid"><div class="panel"><div class="stat">${dueNow.length}</div><small>Probrané k opakování</small></div><div class="panel"><div class="stat">${pending}</div><small>Dosud nezkoušené</small></div><div class="panel"><div class="stat">${weak.length}</div><small>Slabá místa</small></div><div class="panel"><div class="stat">${today}</div><small>Dnes v kombinované lekci</small></div></div><div class="panel"><h2>Plán přípravy</h2><label for="smartDate">Datum zkoušky</label><input id="smartDate" type="date" min="${localDay()}" value="${esc(plan.date)}"><label for="smartDaily">Denní cíl (počet úloh)</label><input id="smartDaily" type="number" min="1" max="200" value="${esc(plan.daily)}"><div class="actions"><button data-smart="plan">Uložit plán</button></div><p>${days === null ? "Datum není nastaveno." : days === 0 ? "Zkouška dnes nebo termín uplynul." : `Do zkoušky zbývá ${days} dní.`} Orientační denní cíl: <b>${target}</b> úloh. Nezahrnuje všechny budoucí opakované pokusy.</p><div class="bar"><span style="width:${Math.min(100, (today / target) * 100)}%"></span></div></div><div class="panel"><h2>Slabá místa podle okruhů</h2>${topics()
    .map((t) => {
      let cs = cards.filter((c) => c.topic === t),
        s = seen.filter((c) => c.topic === t).length,
        w = weak.filter((c) => c.topic === t).length;
      return `<div class="topic"><div><b>${esc(t)}</b><br><small>${w} slabých · ${s}/${cs.length} zkoušených</small></div><button data-smart="focus" data-focus="${esc(t)}">Procvičit</button></div>`;
    })
    .join(
      "",
    )}<p class="muted">Slabé místo je odhad z chyb a sebehodnocení, nikoli objektivní známka. Nezkoušené otázky se vykazují zvlášť.</p></div>`;
}
function renderSmart() {
  let h = title(
    "Adaptivní studium",
    "Inteligentní lekce",
    "Kombinace vybavování a ABCD, přednost mají slabá místa a splatné opakování.",
  );
  if (smart.module !== mod().id) smart.active = false;
  let c = smart.items[smart.i];
  if (!smart.active) {
    h +=
      `<div class="panel"><h2>Nová lekce</h2><label for="smartTopic">Okruh</label><select id="smartTopic"><option value="">Všechny okruhy</option>${topics()
        .map(
          (t) =>
            `<option value="${esc(t)}" ${t === smart.filter ? "selected" : ""}>${esc(t)}</option>`,
        )
        .join(
          "",
        )}</select><label for="smartCount">Počet úloh</label><select id="smartCount">${[6, 12, 20, 30].map((n) => `<option ${n === smart.count ? "selected" : ""}>${n}</option>`).join("")}</select><div class="actions"><button class="primary" data-smart="start">Začít lekci</button></div><p class="muted">Pokud je v okruhu méně otázek, lekce bude kratší. ABCD se střídá s otevřeným vybavováním, pokud jsou možnosti dostupné.</p></div>` +
      smartDashboard();
  } else if (!c) {
    let n = smart.results.length;
    h += `<div class="panel"><h2>Lekce dokončena</h2><p>${n} zodpovězených úloh · ${smart.results.filter((x) => x.r === 3).length} správných / umím · ${smart.results.filter((x) => x.r === 1).length} nejistých · ${smart.results.filter((x) => x.r === 0).length} chybných / nevím</p><p class="muted">Otevřené odpovědi jsou sebehodnocené.</p><button class="primary" data-smart="reset">Další lekce / přehled</button></div>`;
  } else {
    h += `<div class="panel"><div class="eyebrow">${smart.i + 1} / ${smart.items.length} · ${smart.opts.length ? "ABCD" : "Aktivní vybavování"}</div><div class="bar"><span style="width:${(100 * smart.i) / smart.items.length}%"></span></div><p class="muted">${esc(c.source || "Vlastní modul")} ${c.start ? "· str. " + esc(c.start) : ""}</p><h2 class="source">${esc(c.q)}</h2>`;
    if (smart.opts.length) {
      h += smart.opts
        .map(
          (o, i) =>
            `<button class="choice ${smart.shown && o.ok ? "correct" : smart.choice === i ? "wrong" : ""}" data-smart="choose:${i}" ${smart.shown ? "disabled" : ""}>${String.fromCharCode(65 + i)}. ${esc(o.a)}</button>`,
        )
        .join("");
      if (smart.shown)
        h += `<div class="feedback">${smart.opts.map((o, i) => `<p><b>${String.fromCharCode(65 + i)}. ${o.ok ? "Správně" : "Nesprávně"}</b><br>${esc(o.why)}</p>`).join("")}</div><button class="primary" data-smart="next">Další</button>`;
    } else {
      h += smart.shown
        ? `${smart.draft ? `<p class="source">Tvoje odpověď: ${esc(smart.draft)}</p>` : ""}<div class="answer">${esc(c.a)}</div><div class="actions"><button data-smart="rate:0">Nevím</button><button data-smart="rate:1">Váhám</button><button class="primary" data-smart="rate:3">Umím</button></div>`
        : `<label for="smartDraft">Tvoje odpověď (nepovinná)</label><textarea id="smartDraft">${esc(smart.draft || "")}</textarea><button class="primary" data-smart="reveal">Odhalit odpověď</button>`;
    }
    h += `<p class="muted">Zdroj: ${esc(c.source || "Vlastní modul")} ${c.start ? "· str. " + esc(c.start) + "–" + esc(c.end || c.start) : ""}</p><div class="actions"><button data-smart="skip" ${smart.shown && smart.opts.length ? "disabled" : ""}>Přeskočit</button><button data-smart="reset">Ukončit lekci</button></div></div>`;
  }
  $("main").innerHTML = h;
}

document.addEventListener("click", (e) => {
  let b = e.target.closest("[data-smart]");
  if (!b || view !== "smart") return;
  let a = b.dataset.smart,
    c = smart.items[smart.i];
  if (a === "start") {
    smart.filter = $("smartTopic").value;
    smart.count = Number($("smartCount").value);
    return smartStart();
  }
  if (a === "focus") {
    smart.filter = b.dataset.focus;
    return smartStart();
  }
  if (a === "plan") {
    let date = $("smartDate").value,
      daily = Math.max(
        1,
        Math.min(200, Math.round(Number($("smartDaily").value) || 20)),
      );
    state.smartPlans ??= {};
    state.smartPlans[mod().id] = { date, daily };
    save();
    return renderSmart();
  }
  if (a === "reset") {
    smart.active = false;
    return renderSmart();
  }
  if (!c) return;
  if (a === "skip") {
    if (smart.shown && smart.opts.length) return;
    smart.i++;
    smartPrepare();
    return renderSmart();
  }
  if (a === "reveal" && !smart.shown) {
    smart.draft = $("smartDraft").value;
    smart.shown = true;
    renderSmart();
    return;
  }
  if (a.startsWith("choose:") && !smart.shown) {
    smart.choice = Number(a.slice(7));
    if (!smart.opts[smart.choice]) return;
    smart.shown = true;
    return renderSmart();
  }
  if (a === "next" && smart.shown && smart.opts.length) {
    let ok = smart.opts[smart.choice].ok;
    state.quizStats ??= {};
    let s = (state.quizStats[key(c)] ??= { right: 0, wrong: 0 });
    s[ok ? "right" : "wrong"]++;
    return smartRate(ok ? 3 : 0);
  }
  if (a.startsWith("rate:") && !smart.opts.length)
    return smartRate(Number(a.slice(5)));
});

// StudyLab 1.0: onboarding, keyboard navigation and non-destructive module management.
const guide = document.getElementById("releaseGuide");
function openGuide() {
  if (typeof guide.showModal === "function") {
    if (!guide.open) guide.showModal();
  } else guide.setAttribute("open", "");
}
function closeGuide() {
  if (typeof guide.close === "function") guide.close();
  else guide.removeAttribute("open");
}
document.getElementById("guideOpen").addEventListener("click", openGuide);
document.getElementById("guideClose").addEventListener("click", closeGuide);
document.getElementById("guideStart").addEventListener("click", () => {
  closeGuide();
  go("smart");
});
document.getElementById("guideBackup").addEventListener("click", () => {
  closeGuide();
  go("settings");
});

document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-release]")?.dataset.release;
  if (!a || view !== "settings" || locked()) return;
  if (a === "rename") {
    const name = $("renameModule").value.trim();
    if (!name) {
      $("moduleMessage").textContent = "Zadej název předmětu.";
      return;
    }
    mod().name = name;
    save();
    refresh();
    $("moduleMessage").textContent = storageOK
      ? "Předmět přejmenován."
      : "Přejmenováno pouze v paměti. Exportuj zálohu.";
  }
  if (a === "exportModule") {
    download(mod(), "StudyLab-modul.json");
    $("moduleMessage").textContent = "Export modulu připraven.";
  }
});

document.addEventListener("keydown", (e) => {
  if (
    e.defaultPrevented ||
    e.repeat ||
    e.isComposing ||
    guide.open ||
    e.target.closest?.("input,textarea,select,button,[contenteditable]")
  )
    return;
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const target = {
    1: "home",
    2: "smart",
    3: "review",
    4: "quiz",
    5: "library",
    6: "settings",
  }[e.key];
  if (target) {
    e.preventDefault();
    go(target);
    $("main").focus();
  }
});
