const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function load(context, file) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), context);
}

function frame(deferDictionary = false, surface = "日本語", reading = surface) {
  const timers = [];
  let onChanged;
  let onMessage;
  let onMutation;
  let finishDictionary;
  const token = {
    surface_form: surface, basic_form: surface,
    reading, pos: "名詞", word_position: 1,
  };
  function textNode(text) {
    return {
      nodeType: 3, nodeValue: text, parentElement: body, parentNode: body,
      get isConnected() { return body.children.includes(this); },
      replaceWith(replacement) {
        body.children.splice(body.children.indexOf(this), 1, ...(replacement.children || [replacement]));
      },
    };
  }
  const spans = () => body.children.filter((node) => node.className === "libre-furigana-highlight");
  const body = {
    nodeType: 1, isConnected: true, closest: () => null,
    querySelectorAll: spans,
    normalize() {},
  };
  body.children = [textNode(surface)];
  const document = {
    body, readyState: "complete", querySelectorAll: spans,
    createTextNode: textNode,
    createElement() {
      return {
        parentNode: body, style: {}, dataset: {}, setAttribute() {},
        replaceWith(node) { body.children.splice(body.children.indexOf(this), 1, node); },
      };
    },
    createDocumentFragment() {
      return { children: [], appendChild(node) { this.children.push(node); } };
    },
    createTreeWalker(root, flags, filter) {
      const nodes = root.children.filter((node) => node.nodeType === 3 && filter.acceptNode(node) === 1);
      return { nextNode: () => nodes.shift() };
    },
  };
  const globals = {
    console, document, Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
    NodeFilter: { SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2 },
    window: { location: { href: "https://fixture.invalid/" }, setTimeout: (callback) => timers.push(callback) },
    MutationObserver: class {
      constructor(callback) { onMutation = callback; }
      observe() {}
    },
    kuromoji: { builder: () => ({ build(callback) {
      finishDictionary = () => callback(null, { tokenize: () => [token] });
      if (!deferDictionary) finishDictionary();
    } }) },
    browser: {
      runtime: { getURL: (file) => file, onMessage: { addListener: (fn) => { onMessage = fn; } } },
      storage: {
        local: { get: async (defaults) => defaults },
        onChanged: { addListener: (fn) => { onChanged = fn; } },
      },
    },
  };
  const context = vm.createContext(globals);
  load(context, "src/furigana.js");
  load(context, "src/content.js");
  const settle = () => new Promise(setImmediate);
  return {
    spans, settle, finishDictionary: () => finishDictionary(),
    change: (key, value) => onChanged({ [key]: { newValue: value } }, "local"),
    message: (type) => onMessage({ type }),
    addText() {
      const node = textNode("日本語");
      body.children.push(node);
      onMutation([{ type: "childList", addedNodes: [node] }]);
    },
    text: () => body.children.map((node) => node.nodeValue ?? node.textContent).join(""),
    async run() {
      await settle();
      while (timers.length) {
        timers.shift()();
        await settle();
      }
    },
  };
}

test("open frame reacts to imports, mutations, refresh and toggles", async () => {
  const page = frame();
  await page.run();
  assert.equal(page.spans().length, 0);
  page.change("userWords", ["日本語"]);
  await page.run();
  assert.equal(page.spans().length, 0);
  page.change("userWords", { entries: [["別語", 31]] });
  await page.run();
  assert.equal(page.spans()[0].style.textDecorationColor, "#808080");
  page.change("userWords", { entries: [["日本語", null]] });
  await page.run();
  assert.equal(page.spans()[0].style.textDecorationColor, "#C82222");
  page.change("userWords", { entries: [["日本語", 30]] });
  await page.run();
  assert.equal(page.spans()[0].style.textDecorationColor, "#CC8500");
  page.change("userWords", { entries: [["日本語", 31]] });
  await page.run();
  assert.equal(page.spans()[0].style.textDecorationColor, "#00cc22");
  const originalSpan = page.spans()[0];
  page.change("underlineAppearance", { colors: { known: "#115599" }, thickness: 6 });
  assert.equal(page.spans()[0], originalSpan);
  assert.equal(originalSpan.style.textDecorationColor, "#115599");
  assert.equal(originalSpan.style.textDecorationThickness, "6px");
  page.addText();
  await page.run();
  await page.message("libre-furigana-refresh");
  await page.run();
  assert.equal((await page.message("libre-furigana-status")).annotationCount, 2);
  assert.ok(page.spans().every((span) => span.style.textDecorationThickness === "6px"));
  page.change("enabled", false);
  assert.equal(page.spans().length, 0);
  assert.equal(page.text(), "日本語日本語");
  page.change("enabled", true);
  await page.run();
  assert.equal(page.spans().length, 2);
  page.change("userWords", undefined);
  await page.run();
  assert.equal(page.spans().length, 0);
});

test("kana variants match a unique reading, with exact spelling taking priority", async () => {
  const page = frame(false, "すべて", "スベテ");
  await page.settle();
  page.change("userWords", { entries: [["全て", 31, ["名詞:すべて"]]] });
  await page.run();
  assert.equal(page.spans()[0].dataset.libreFuriganaCategory, "known");
  assert.equal(page.text(), "すべて");
  page.change("userWords", { entries: [["全て", 31, ["名詞:すべて"]], ["すべて", null]] });
  await page.run();
  assert.equal(page.spans()[0].dataset.libreFuriganaCategory, "new");
});

test("homophones in kanji and ambiguous kana readings remain unknown", async () => {
  for (const surface of ["橋", "はし"]) {
    const page = frame(false, surface, "ハシ");
    await page.settle();
    const entries = [["箸", 31, ["名詞:はし"]]];
    if (surface === "はし") {
      entries.push(["端", null, ["名詞:はし"]]);
    }
    page.change("userWords", { entries });
    await page.run();
    assert.equal(page.spans()[0].dataset.libreFuriganaCategory, "unknown");
  }
});

test("disabling while the dictionary loads invalidates the queued scan", async () => {
  const page = frame(true);
  await page.settle();
  page.change("userWords", { entries: [["日本語", 31]] });
  await page.run();
  page.change("enabled", false);
  page.finishDictionary();
  await page.run();
  assert.equal(page.spans().length, 0);
  page.change("enabled", true);
  await page.run();
  assert.equal(page.spans().length, 1);
});

test("popup imports through its load button and reports failures without losing words", async () => {
  const html = fs.readFileSync(path.join(__dirname, "../popup/popup.html"), "utf8");
  const inputs = new Map(Array.from(html.matchAll(/id="([^"]+)"/g), ([, id]) => [id, {
    value: "", style: {}, hidden: id === "emptyImportActions", addEventListener(event, callback) { this[event] = callback; },
  }]));
  const stored = { userWords: { entries: [["既存", 60]] } };
  const actions = [];
  let unavailable = false;
  let empty = false;
  const context = vm.createContext({
    AbortSignal,
    document: {
      getElementById: (id) => inputs.get(id) ?? null,
      createElement: () => ({
        content: {},
        set innerHTML(value) { this.content.textContent = value.replace(/<[^>]+>/g, ""); },
      }),
    },
    kuromoji: { builder: () => ({ build: (done) => done(null, {
      tokenize: (text) => text.split(/\s+/).map((word) => ({
        surface_form: word, basic_form: word, reading: word, pos: "名詞",
      })),
    }) }) },
    browser: {
      storage: { local: {
        get: async (defaults) => ({ ...defaults, ...stored }),
        set: async (values) => Object.assign(stored, values),
        remove: async (key) => { delete stored[key]; },
      } },
      tabs: { query: async () => [] },
    },
    async fetch(url, request) {
      assert.equal(url, "http://127.0.0.1:8765");
      const { action } = JSON.parse(request.body);
      actions.push(action);
      if (unavailable) throw new Error("offline");
      const results = {
        version: 6, findCards: empty ? [] : [7, 8, 9, 10],
        cardsInfo: [
          { type: 2, interval: 31, fields: { Word: { value: "<b>日本語</b>" } } },
          { type: 2, interval: 30, fields: { Word: { value: "日本語 勉強" } } },
          { type: 1, interval: -600, fields: { Word: { value: "練習" } } },
          { type: 0, interval: 0, fields: { Word: { value: "日本語 新聞" } } },
        ],
      };
      return { ok: true, json: async () => ({ result: results[action], error: null }) };
    },
  });
  load(context, "src/furigana.js");
  load(context, "popup/popup.js");
  await new Promise(setImmediate);
  assert.equal(inputs.get("thickness").value, "3");
  assert.equal(inputs.get("color-unknown").value, "#808080");
  inputs.get("color-known").value = "#225588";
  inputs.get("thickness").value = "7";
  inputs.get("thickness").input();
  assert.equal(inputs.get("sample-known").style.textDecorationThickness, "7px");
  assert.equal(stored.underlineAppearance, undefined);
  await inputs.get("color-known").change();
  assert.equal(stored.underlineAppearance.colors.known, "#225588");
  assert.equal(stored.underlineAppearance.thickness, 7);
  await inputs.get("resetAppearance").click();
  assert.equal(stored.underlineAppearance.thickness, 3);
  assert.equal(stored.underlineAppearance.colors.known, "#00cc22");
  await inputs.get("load").click();
  assert.deepEqual(actions, ["version", "findCards", "cardsInfo"]);
  const entries = () => JSON.parse(JSON.stringify(stored.userWords.entries));
  const expected = [["日本語", 31], ["勉強", 30], ["練習", 0], ["新聞", null]]
    .map(([word, interval]) => [word, interval, ["名詞:" + word]]);
  assert.deepEqual(entries(), expected);
  assert.match(inputs.get("statusMessage").textContent, /Loaded 4/);
  empty = true;
  await inputs.get("load").click();
  assert.match(inputs.get("statusMessage").textContent, /returned no cards/);
  assert.equal(inputs.get("emptyImportActions").hidden, false);
  assert.deepEqual(entries(), expected);
  inputs.get("cancelImport").click();
  assert.equal(inputs.get("emptyImportActions").hidden, true);
  assert.deepEqual(entries(), expected);
  unavailable = true;
  await inputs.get("load").click();
  assert.match(inputs.get("statusMessage").textContent, /offline/);
  assert.deepEqual(entries(), expected);
  unavailable = false;
  await inputs.get("load").click();
  await inputs.get("clearVocabulary").click();
  assert.equal(stored.userWords, undefined);
  assert.equal(inputs.get("load").disabled, false);
});
