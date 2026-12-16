"use strict";
const base = new URL("./", location.href).href;
let records = [],
  catalog = [],
  db,
  objectURL,
  busy = false,
  registration;
const mb = (n) =>
  (n / 1048576).toLocaleString("cs", { maximumFractionDigits: 2 }) + " MiB";
const result = (s, error = false) => {
  $("result").textContent = s;
  $("result").className = error ? "error" : "";
};
function reportError(e) {
  $("manager").open = true;
  result(
    e.name === "QuotaExceededError"
      ? "Nedostatek místa. Uvolni místo a zkus to znovu."
      : e.message,
    true,
  );
  $("shelf").scrollIntoView();
}
function clearPageURL() {
  if (objectURL) URL.revokeObjectURL(objectURL);
  objectURL = null;
}
function pageURL(s, p) {
  const value = s.pageImages[p];
  return value instanceof Blob
    ? (objectURL = URL.createObjectURL(value))
    : value;
}
function comparison(m) {
  const c = m.comparison;
  if (!c || !locked()) return "";
  return (
    "<details><summary>" +
    esc(c.title) +
    "</summary><p>" +
    esc(c.text) +
    '</p><div class="actions">' +
    c.links
      .map(([i, p]) =>
        button(m.sources[i].name + " · " + p, "page:" + i + ":" + (p - 1)),
      )
      .join("") +
    "</div></details>"
  );
}
function lessonsFor(s, i) {
  const list = (locked() ? mod().lessons : []).filter((l) => l.s === i);
  return list.length ? list : [{ a: 1, b: s.pages.length, t: s.name }];
}
function available(v) {
  const m = mod();
  if (!current) return v === "settings";
  if (
    !locked() &&
    ["draw", "notesQuestions", "order", "match", "drill"].includes(v)
  )
    return false;
  return (
    {
      lessons: m.sources?.length || 0,
      library: m.sources?.length || 0,
      draw: m.diagrams?.length || 0,
      notesQuestions: m.noteQuestions?.length || 0,
      quiz: m.cards.some((c) => c.quiz),
      order: m.sequences?.length || 0,
      drill: m.terms?.length || 0,
      match: locked() && new Set(m.terms.map((t) => t.t.toLowerCase())).size > 1,
    }[v] ?? true
  );
}
function setCurrent(m) {
  current = m;
  if (m) state.selected = m.id;
  smart.active = false;
  smart.items = [];
  smart.filter = "";
  smart.draft = "";
  smart.results = [];
  smart.opts = [];
  sourceIndex = page = drawIndex = 0;
  quizSource = notesFilter = "";
  queue = [];
  quiz = [];
  exItems = [];
  exChoices = [];
  drawing = false;
  clearPageURL();
}
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("StudyLab.modules:" + base, 1);
    req.onupgradeneeded = () => {
      for (const name of ["records", "files"])
        req.result.createObjectStore(name);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function readDB(name, id) {
  return new Promise((resolve, reject) => {
    const store = db.transaction(name).objectStore(name);
    const req = id === undefined ? store.getAll() : store.get(id);
    req.onsuccess = () =>
      resolve(
        req.result instanceof ArrayBuffer ? new Blob([req.result]) : req.result,
      );
    req.onerror = () => reject(req.error);
  });
}
// Compare the previous revision inside the write transaction, including across tabs.
function commit(record, blob, previous) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["records", "files"], "readwrite");
    const meta = tx.objectStore("records"),
      files = tx.objectStore("files");
    const req = meta.get(record.id);
    req.onsuccess = () => {
      if (req.result?.revision !== previous?.revision) {
        tx.abort();
        return;
      }
      record.revision = crypto.randomUUID();
      meta.put(record, record.id);
      if (blob) files.put(blob, record.id);
      else files.delete(record.id);
    };
    tx.oncomplete = resolve;
    tx.onabort = () =>
      reject(tx.error || Error("Obsah se změnil v jiném okně. Obnov stránku."));
  });
}
async function refreshRecords() {
  records = db ? await readDB("records") : [];
  installed = records.filter((r) => r.size);
}
async function load(id) {
  const custom = state.modules.find((m) => m.id === id);
  if (custom) return custom;
  if (!installed.some((m) => m.id === id)) return null;
  return Format.parse(await readDB("files", id));
}
async function selectModule(id) {
  const m = await load(id);
  if (!m) throw Error("Předmět není nainstalovaný.");
  setCurrent(m);
  save();
  go("home");
  $("manager").open = false;
  result("");
  paint();
}
async function restoreBackup(o) {
  if (
    (o.packages !== undefined &&
      (!Array.isArray(o.packages) ||
        o.packages.some((r) => !r || typeof r.name !== "string"))) ||
    o.format !== "studylab-backup-1"
  )
    throw Error("Neplatný formát zálohy.");
  const restored = validatedState(o);
  if (restored.modules.some((m) => records.some((r) => r.id === m.id)))
    throw Error("Konflikt ID vlastního a instalovaného předmětu.");
  if (
    !confirm(
      "Nahradit pokrok a vlastní otázky zálohou? Před pokračováním si ulož současnou zálohu.",
    )
  )
    return;
  const old = state,
    blocked = storageBlocked;
  state = restored;
  storageBlocked = false;
  save();
  if (!storageOK) {
    state = old;
    storageBlocked = blocked;
    throw Error("Zálohu nelze zapsat. Původní stav zachován.");
  }
  await startView();
  result(
    "Záloha obnovena. " +
      (o.packages || [])
        .filter((r) => r.size && !installed.some((m) => m.id === r.id))
        .map((r) => "Importuj " + r.name + ".")
        .join(" "),
  );
}
async function startView() {
  let m;
  try {
    m = (await load(state.selected)) || (await load(all()[0]?.id));
  } catch (e) {
    reportError(e);
  }
  const preferred = state.selected;
  setCurrent(m);
  state.selected = preferred;
  go(m ? "home" : "settings");
  $("manager").open = !m;
  if (!m && !$("result").textContent)
    result("Pro Softwarové inženýrství vyber soubor swi.slm. Pokud přecházíš z 1.0.1, po importu nejprve ověř svůj pokrok.");
  paint();
}
function paint() {
  const list = [
    ...records,
    ...catalog.filter((c) => !records.some((r) => r.id === c.id)),
  ];
  $("badge").textContent = "· " + installed.length + " offline";
  $("registry").innerHTML =
    list
      .map((r, i) => {
        const remote = catalog.find((c) => c.id === r.id);
        const update = remote && Format.newer(remote.version, r.version);
        const btn = (action, label) =>
          '<button data-op="' +
          action +
          '" data-index="' +
          i +
          '">' +
          esc(label) +
          "</button>";
        return (
          "<article><h3>" +
          esc(r.name) +
          "</h3><small>" +
          esc(r.id) +
          " · v" +
          esc(r.version) +
          " · " +
          (r.size
            ? mb(r.size) + " offline · " + r.count + " otázek"
            : "nenainstalováno") +
          '</small><div class="actions">' +
          (r.size
            ? btn("open", current?.id === r.id ? "Pokračovat" : "Studovat") +
              btn("export", "Uložit soubor") +
              btn("remove", "Uvolnit místo")
            : "") +
          (remote && (update || !r.size)
            ? btn(
                "install",
                (update ? "Aktualizovat na " : "Stáhnout ") +
                  remote.version +
                  " · " +
                  mb(remote.bytes),
              )
            : "") +
          "</div></article>"
        );
      })
      .join("") ||
    "<p>Vyber soubor předmětu ze zařízení nebo vytvoř vlastní otázky v Nastavení.</p>";
  $("registry").onclick = (e) => {
    const b = e.target.closest("[data-op]");
    if (!b) return;
    const r = list[b.dataset.index];
    run(async () => {
      if (b.dataset.op === "open") return selectModule(r.id);
      if (b.dataset.op === "install")
        return fetchPackage(catalog.find((c) => c.id === r.id));
      if (b.dataset.op === "export") {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(await readDB("files", r.id));
        a.download = r.id + r.ext;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        return;
      }
      if (
        !confirm(
          "Odebrat učivo „" +
            r.name +
            "“? Pokrok i plán zůstanou. Pro návrat budeš potřebovat soubor nebo katalog.",
        )
      )
        return;
      await commit({ ...r, size: 0 }, null, r);
      await refreshRecords();
      if (r.id === "swi") $("legacy").hidden = true;
      if (current?.id === r.id) await startView();
      paint();
      $("manager").open = true;
      result("Uvolněno " + mb(r.size) + ". Pokrok zůstává.");
    }).catch(reportError);
  };
  const total =
    "Balíčky celkem " +
    mb(installed.reduce((n, r) => n + r.size, 0)) +
    " · vlastní předměty " +
    state.modules.length;
  $("space").textContent = total;
  navigator.storage
    ?.estimate?.()
    .then((s) => {
      if (s.quota)
        $("space").textContent =
          total +
          " · celý web využívá přibližně " +
          mb(s.usage) +
          " z " +
          mb(s.quota);
    })
    .catch(() => {});
}
async function run(fn) {
  if (busy) throw Error("Počkej na dokončení předchozí operace.");
  busy = true;
  $("modules").disabled = true;
  try {
    return await fn();
  } finally {
    busy = false;
    $("modules").disabled = false;
  }
}
function importPackage(file) {
  return run(() => install(file));
}
async function install(file, entry) {
  if (!db) throw Error("Úložiště předmětů není dostupné.");
  result("Kontroluji obsah…");
  // Store bytes in IndexedDB. Use Blob slices for decoding individual pages.
  const buffer = file instanceof ArrayBuffer ? file : await file.arrayBuffer();
  const blob = new Blob([buffer], { type: "application/octet-stream" });
  const binary = (await blob.slice(0, 4).text()) === "SLM1";
  let parsed;
  if (!binary) {
    const o = (parsed = JSON.parse(await blob.text()));
    if (
      !entry &&
      !o.format &&
      valid(o) &&
      Format.id(o.id) &&
      o.id !== "swi" &&
      !records.some((r) => r.id === o.id) &&
      !all().some((r) => r.id === o.id)
    ) {
      state.modules.push(o);
      setCurrent(o);
      save();
      go("home");
      paint();
      result(
        storageOK
          ? "Vlastní modul přidán."
          : "Uložení selhalo. Exportuj zálohu.",
        !storageOK,
      );
      return;
    }
  }
  const m = parsed ? Format.validate(parsed) : await Format.parse(blob);
  if (
    entry &&
    (m.id !== entry.id || m.version !== entry.version || m.name !== entry.name)
  )
    throw Error("Neshoda s katalogem.");
  if (state.modules.some((x) => x.id === m.id))
    throw Error("ID už používá vlastní předmět.");
  const prev = records.find((r) => r.id === m.id);
  const docs = m.sources.map((s) => ({ id: s.id, n: s.pages.length }));
  if (prev) {
    if (
      !Format.newer(m.version, prev.version) &&
      (prev.size || m.version !== prev.version)
    )
      throw Error("Použij novější verzi modulu.");
    if (prev.docs.some((d, i) => d.id !== docs[i]?.id || d.n > docs[i].n))
      throw Error("Zdroje změnily pořadí nebo ztratily strany.");
    if (
      prev.size &&
      !confirm(
        "Aktualizovat " +
          m.name +
          " z " +
          prev.version +
          " na " +
          m.version +
          "? Pokrok bude zachován.",
      )
    ) {
      result("Aktualizace zrušena.");
      return;
    }
  }
  const images = m.sources.flatMap((s) => s.pageImages || []).filter(Boolean);
  for (let i = 0; i < images.length; i += 4) {
    result(
      "Ověřuji předlohy " +
        Math.min(images.length, i + 4) +
        " / " +
        images.length,
    );
    await Promise.all(
      images.slice(i, i + 4).map(async (value) => {
        const img = new Image(),
          url = typeof value === "string" ? value : URL.createObjectURL(value);
        try {
          img.src = url;
          await img.decode();
        } catch {
          throw Error("Nečitelná obrazová strana.");
        } finally {
          img.removeAttribute("src");
          if (typeof value !== "string") URL.revokeObjectURL(url);
        }
      }),
    );
  }
  result("Ukládám do zařízení…");
  await commit(
    {
      id: m.id,
      name: m.name,
      version: m.version,
      size: blob.size,
      count: m.cards.length,
      docs,
      ext: binary ? ".slm" : ".json",
    },
    buffer,
    prev,
  );
  await refreshRecords();
  setCurrent(m);
  save();
  go("home");
  paint();
  $("manager").open = false;
  result(
    m.name +
      " · v" +
      m.version +
      " uloženo offline." +
      (storageOK ? "" : " Pokrok nelze uložit, exportuj zálohu."),
    !storageOK,
  );
  if (m.id === "swi") await legacyCache().catch(() => {});
}
async function legacyCache() {
  const key = "studylab-018-images";
  if (!window.caches || !(await caches.has(key))) return;
  const cache = await caches.open(key);
  const old = (await cache.keys()).filter((r) =>
    r.url.startsWith(base + "modules/swi/images/"),
  );
  if (!old.length) return;
  $("legacy").hidden = false;
  $("legacy").textContent =
    "Odstranit starou kopii SWI 1.0.1 (" + old.length + " stran)";
  $("legacy").onclick = async () => {
    if (!confirm("Odstranit starou obrazovou cache 1.0.1 z této adresy?"))
      return;
    for (const r of old) await cache.delete(r);
    $("legacy").hidden = true;
    paint();
  };
}
async function request(path) {
  const r = await fetch("./modules/" + path, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(120000),
  });
  if (!r.ok) throw Error("Stažení selhalo (HTTP " + r.status + ").");
  return r;
}
async function fetchPackage(c) {
  result("Stahuji " + c.name + "…");
  const bytes = await (await request(c.file)).arrayBuffer();
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  if (hash !== c.sha256 || bytes.byteLength !== c.bytes)
    throw Error("Nesouhlasí kontrolní součet nebo velikost.");
  await install(bytes, c);
}
async function discover() {
  try {
    const list = await (await request("index.json")).json();
    if (
      !Array.isArray(list) ||
      new Set(list.map((c) => c.id)).size !== list.length ||
      !list.every(
        (c) =>
          Format.id(c.id) &&
          Format.version(c.version) &&
          typeof c.name === "string" &&
          Number.isSafeInteger(c.bytes) &&
          c.bytes > 0 &&
          /^[a-f0-9]{64}$/.test(c.sha256) &&
          typeof c.file === "string" &&
          /^[a-zA-Z0-9_-]+\.(slm|json)$/.test(c.file),
      )
    )
      throw Error();
    catalog = list;
    $("network").textContent =
      "Katalog zkontrolován · " + list.length + " předmětů na serveru.";
    paint();
    const news = list.filter(
      (c) =>
        !records.some(
          (r) => r.id === c.id && !Format.newer(c.version, r.version),
        ),
    );
    if (news.length) $("badge").textContent += " · novinky " + news.length;
  } catch {
    $("network").textContent =
      "Katalog není dostupný. Uložené předměty fungují bez připojení.";
  }
}
$("importButton").onclick = () => $("package").click();
$("package").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (f)
    try {
      await importPackage(f);
    } catch (err) {
      reportError(err);
    }
};
$("check").onclick = async () => {
  $("network").textContent = "Kontroluji…";
  await discover();
  try {
    await registration?.update();
  } catch {}
};
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  $("pwaInstall").hidden = false;
  $("pwaInstall").onclick = () => {
    e.prompt();
    $("pwaInstall").hidden = true;
  };
});
async function worker() {
  const label = $("pwaStatus");
  try {
    const old = navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      label.textContent = old
        ? "Je připravené nové jádro. Po dokončení lekce obnov stránku."
        : "Jádro připraveno offline.";
    });
    registration = await navigator.serviceWorker.register("./sw.js", {
      updateViaCache: "none",
    });
    await navigator.serviceWorker.ready;
    label.textContent = navigator.serviceWorker.controller
      ? "Jádro připraveno offline."
      : "Počkej na dokončení instalace nebo obnov stránku.";
  } catch {
    label.textContent =
      "Offline režim vyžaduje HTTPS nebo localhost a povolené ukládání.";
  }
}
(async () => {
  worker();
  try {
    db = await openDB();
    await refreshRecords();
  } catch (e) {
    reportError(e);
  }
  await startView();
  discover();
  if (installed.some((m) => m.id === "swi"))
    await legacyCache().catch(() => {});
})().catch(reportError);
