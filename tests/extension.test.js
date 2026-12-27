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

test("word color and underline can be switched independently on an open page", async () => {
  const page = frame();
  await page.settle();
  page.change("userWords", { entries: [["日本語", 31]] });
  const palette = { colors: { known: "#115599" }, thickness: 5 };
  page.change("underlineAppearance", palette);
  await page.run();
  const span = page.spans()[0];
  assert.equal(span.style.color, "");
  assert.equal(span.style.textDecorationLine, "underline");

  page.change("underlineAppearance", { ...palette, colorText: true });
  assert.equal(page.spans()[0], span);
  assert.equal(span.style.color, "#115599");
  assert.equal(span.style.textDecorationColor, "#115599");
  assert.equal(span.style.textDecorationThickness, "5px");

  page.change("underlineAppearance", { ...palette, colorText: true, underline: false });
  assert.equal(span.style.textDecorationLine, "none");
  page.addText();
  await page.run();
  assert.equal(page.spans().length, 2);
  for (const word of page.spans()) {
    assert.equal(word.style.color, "#115599");
    assert.equal(word.style.textDecorationLine, "none");
  }

  page.change("underlineAppearance", { colorText: false, underline: false });
  page.addText();
  await page.run();
  assert.equal(page.spans().length, 0);
  assert.equal(page.text(), "日本語日本語日本語");
  page.change("underlineAppearance", { colorText: true, underline: false });
  await page.run();
  assert.equal(page.spans().length, 3);
  assert.equal(page.spans()[0].style.color, "#00cc22");
  page.change("underlineAppearance", undefined);
  assert.equal(page.spans()[0].style.color, "");
  assert.equal(page.spans()[0].style.textDecorationLine, "underline");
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

function extension(stored, fetch) {
  const alarms = new Map();
  const listeners = [];
  let onMessage;
  let onAlarm;
  const getURL = (path) => "moz-extension://fixture/" + path;
  const browser = {
    runtime: {
      getURL,
      onMessage: { addListener(fn) { onMessage = fn; } },
      sendMessage: (message) => onMessage(message, { url: getURL("popup/popup.html") }),
    },
    alarms: {
      create: (key, alarm) => alarms.set(key, alarm),
      clear: (key) => alarms.delete(key),
      onAlarm: { addListener(fn) { onAlarm = fn; } },
    },
    storage: {
      onChanged: { addListener(fn) { listeners.push(fn); } },
      local: {
        get: async (defaults) => ({ ...defaults, ...stored }),
        async set(values) {
          const changes = {};
          for (const [key, newValue] of Object.entries(values)) {
            changes[key] = { oldValue: stored[key], newValue };
            stored[key] = newValue;
          }
          listeners.forEach((fn) => fn(changes, "local"));
        },
        async remove(keys) {
          const changes = {};
          for (const key of keys) {
            changes[key] = { oldValue: stored[key] };
            delete stored[key];
          }
          listeners.forEach((fn) => fn(changes, "local"));
        },
      },
    },
  };
  const context = vm.createContext({
    AbortSignal,
    DOMParser: class {
      parseFromString(value, type) {
        assert.equal(type, "text/html");
        return { body: { textContent: value.replace(/<[^>]+>/g, "") } };
      }
    },
    kuromoji: { builder: () => ({ build: (done) => done(null, {
      tokenize: (text) => text.split(/\s+/).map((word) => ({
        surface_form: word, basic_form: word, reading: word, pos: "名詞",
      })),
    }) }) },
    browser, fetch,
  });
  load(context, "src/furigana.js");
  load(context, "src/background.js");
  return { browser, alarms, tick: () => onAlarm({ name: "freegaku-sync" }) };
}

async function popup(stored, fetch, status) {
  const html = fs.readFileSync(path.join(__dirname, "../popup/popup.html"), "utf8");
  const inputs = new Map(Array.from(html.matchAll(/id="([^"]+)"/g), ([, id]) => [id, {
    value: "", style: {}, dataset: {}, hidden: id === "emptyImportActions",
    children: [], appendChild(child) { this.children.push(child); },
    addEventListener(event, callback) { this[event] = callback; },
  }]));
  const { browser } = extension(stored, fetch);
  browser.tabs = {
    query: async () => [{ id: 8 }],
    sendMessage: async (id, message, options) => {
      assert.equal(options.frameId, 0);
      return status;
    },
  };
  const context = vm.createContext({
    browser,
    document: {
      getElementById: (id) => inputs.get(id) ?? null,
      createElement: () => ({}),
    },
    setTimeout: (callback) => setImmediate(callback),
    clearTimeout: clearImmediate,
  });
  load(context, "src/furigana.js");
  load(context, "popup/popup.js");
  await new Promise(setImmediate);
  return inputs;
}

test("popup previews and resets the saved highlighting settings", async () => {
  const stored = {};
  const inputs = await popup(stored);
  assert.equal(inputs.get("palette").value, "Freegaku");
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
  const colorText = inputs.get("colorText");
  const underline = inputs.get("underline");
  const sample = inputs.get("sample-known");
  assert.equal(colorText.checked, false);
  assert.equal(underline.checked, true);
  colorText.checked = true;
  await colorText.change();
  assert.equal(sample.style.color, "#225588");
  assert.equal(sample.style.textDecorationLine, "underline");
  underline.checked = false;
  await underline.change();
  assert.equal(stored.underlineAppearance.colorText, true);
  assert.equal(stored.underlineAppearance.underline, false);
  assert.equal(sample.style.textDecorationLine, "none");
  assert.equal(inputs.get("thickness").disabled, true);
  await inputs.get("resetAppearance").click();
  assert.equal(colorText.checked, false);
  assert.equal(underline.checked, true);
  assert.equal(inputs.get("thickness").disabled, false);
  assert.equal(sample.style.color, "");
  assert.equal(sample.style.textDecorationLine, "underline");
  assert.equal(stored.underlineAppearance.thickness, 3);
  assert.equal(stored.underlineAppearance.colors.known, "#00cc22");
  assert.equal(inputs.get("palette").value, "Freegaku");
});

test("palettes update all categories and preserve the last manual colors across sessions", async () => {
  const stored = { underlineAppearance: {
    colors: { known: "#225588" }, thickness: 7, colorText: true, underline: false,
  } };
  const inputs = await popup(stored);
  const palette = inputs.get("palette");
  assert.equal(palette.value, "Custom");
  const names = palette.children.map((option) => option.textContent);
  assert.ok(names.includes("Gruvbox Dark"));
  assert.ok(names.includes("Nord"));
  for (const name of names.filter((name) => name !== "Custom")) {
    palette.value = name;
    await palette.change({ target: palette });
    assert.equal(palette.value, name);
    const appearance = stored.underlineAppearance;
    assert.equal(appearance.thickness, 7);
    assert.equal(appearance.colorText, true);
    assert.equal(appearance.underline, false);
    for (const category of ["new", "learning", "known", "unknown"]) {
      const color = appearance.colors[category];
      assert.match(color, /^#[0-9a-f]{6}$/i);
      assert.equal(inputs.get("color-" + category).value, color);
      assert.equal(inputs.get("sample-" + category).style.color, color);
    }
  }
  palette.value = "Nord";
  await palette.change({ target: palette });
  assert.equal(stored.underlineAppearance.colors.known, "#a3be8c");
  const reopened = await popup(stored);
  const selector = reopened.get("palette");
  assert.equal(selector.value, "Nord");
  assert.equal(reopened.get("palettePreview").dataset.tone, "dark");
  selector.value = "Custom";
  await selector.change({ target: selector });
  assert.equal(stored.underlineAppearance.colors.known, "#225588");
  selector.value = "Gruvbox Light";
  await selector.change({ target: selector });
  assert.equal(reopened.get("palettePreview").dataset.tone, "light");
  reopened.get("color-new").value = "#bb1111";
  await reopened.get("color-new").change();
  assert.equal(selector.value, "Custom");
  assert.equal(stored.underlineAppearance.colors.new, "#bb1111");
});

test("popup imports through its load button and reports failures without losing words", async () => {
  const stored = { userWords: { entries: [["既存", 60]] } };
  const actions = [];
  let unavailable = false;
  let empty = false;
  const inputs = await popup(stored, async (url, request) => {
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
  });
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

test("hidden words stay in page statistics without decoration, tooltip or added space", async () => {
  const page = frame();
  await page.settle();
  page.change("userWords", { entries: [["日本語", 31]] });
  await page.run();
  const word = page.spans()[0];
  assert.equal(word.style.marginInlineEnd, "0.15em");
  page.change("underlineAppearance", { spacing: 0, colorText: true });
  assert.equal(word.style.marginInlineEnd, "0em");
  page.change("underlineAppearance", { spacing: 0.4, colorText: true, visible: { known: false } });
  page.addText();
  await page.run();
  assert.equal(page.text(), "日本語日本語");
  for (const span of page.spans()) {
    assert.equal(span.style.color, "");
    assert.equal(span.style.textDecorationLine, "none");
    assert.equal(span.style.marginInlineEnd, "");
    assert.equal(span.title, "");
  }
  const status = await page.message("libre-furigana-status");
  assert.equal(status.annotationCount, 0);
  assert.equal(status.counts.known, 2);
  page.change("underlineAppearance", { spacing: 0.4, visible: { unknown: false } });
  assert.equal(page.spans()[0], word);
  assert.equal(word.style.marginInlineEnd, "0.4em");
  assert.equal(word.title, "日本語 · known");
  assert.equal((await page.message("libre-furigana-status")).annotationCount, 2);
});

test("popup shows main-frame percentages and persists visibility and zero spacing", async () => {
  const stored = {};
  const status = {
    enabled: true, hasVocabulary: true, tokenizer: "ready", annotationCount: 6,
    counts: { known: 3, learning: 2, new: 1, unknown: 0 },
  };
  const inputs = await popup(stored, undefined, status);
  assert.equal(inputs.get("wordTotal").textContent, "6 words on page");
  assert.equal(inputs.get("stats-known").textContent, "3 · 50.0%");
  assert.equal(inputs.get("stats-learning").textContent, "2 · 33.3%");
  assert.equal(inputs.get("stats-new").textContent, "1 · 16.7%");
  assert.equal(inputs.get("stats-unknown").textContent, "0 · 0.0%");
  inputs.get("visible-known").checked = false;
  await inputs.get("visible-known").change();
  inputs.get("spacing").value = "0";
  await inputs.get("spacing").change();
  inputs.get("palette").value = "Nord";
  await inputs.get("palette").change();
  const reopened = await popup(stored, undefined, { ...status, counts: {} });
  assert.equal(reopened.get("visible-known").checked, false);
  assert.equal(reopened.get("sample-known").style.textDecorationLine, "none");
  assert.equal(reopened.get("spacingValue").textContent, "0 em");
  assert.equal(reopened.get("stats-new").textContent, "0 · 0.0%");
  await reopened.get("resetAppearance").click();
  assert.equal(stored.underlineAppearance.spacing, 0.15);
  assert.equal(stored.underlineAppearance.visible.known, true);
});

test("background sync is opt-in, runs without the popup and preserves vocabulary on failure", async () => {
  const stored = { ankiDeck: "Test", ankiField: "Expression" };
  let interval = 10;
  let calls = 0;
  let empty = false;
  let offline = false;
  const { alarms, browser, tick } = extension(stored, async (url, request) => {
    calls += 1;
    if (offline) throw new Error("offline");
    const { action, params } = JSON.parse(request.body);
    if (action === "findCards") assert.equal(params.query, 'deck:"Test"');
    const data = {
      version: 6, findCards: empty ? [] : [8],
      cardsInfo: [{ type: 2, interval, fields: { Expression: { value: "日本語" } } }],
    };
    return { ok: true, json: async () => ({ result: data[action] }) };
  });
  const settle = () => new Promise(setImmediate);
  await settle();
  assert.equal(alarms.size, 0);
  await tick();
  assert.equal(calls, 0);
  await browser.storage.local.set({ autoSync: true });
  await settle();
  assert.equal(alarms.get("freegaku-sync").periodInMinutes, 30);
  assert.equal(stored.userWords.entries[0][1], 10);
  const initial = stored.userWords;
  await tick();
  assert.equal(stored.userWords, initial);
  interval = 35;
  await tick();
  assert.equal(stored.userWords.entries[0][1], 35);
  const { userWords, lastSync } = stored;
  assert.ok(lastSync > 0);
  empty = true;
  await tick();
  assert.match(stored.syncError, /no cards/);
  offline = true;
  await tick();
  assert.match(stored.syncError, /offline/);
  assert.equal(stored.userWords, userWords);
  assert.equal(stored.lastSync, lastSync);
  await browser.storage.local.set({ autoSync: false });
  assert.equal(alarms.size, 0);
  const previous = calls;
  await tick();
  assert.equal(calls, previous);
});

test("scheduled sync restores the alarm and discards results after a deck change", async () => {
  const stored = { autoSync: true, lastSync: Date.now() };
  let finish;
  const { alarms, browser, tick } = extension(stored, async (url, request) => {
    const { action } = JSON.parse(request.body);
    if (action === "cardsInfo") {
      await new Promise((resolve) => { finish = resolve; });
    }
    const results = {
      version: 6, findCards: [8],
      cardsInfo: [{ type: 2, interval: 35, fields: { Word: { value: "日本語" } } }],
    };
    return { ok: true, json: async () => ({ result: results[action] }) };
  });
  await new Promise(setImmediate);
  assert.equal(alarms.size, 1);
  const pending = tick();
  await new Promise(setImmediate);
  const result = await browser.runtime.sendMessage({ type: "freegaku-import" });
  assert.match(result.error, /already running/);
  await browser.storage.local.set({ ankiDeck: "Other" });
  finish();
  await pending;
  assert.equal(stored.userWords, undefined);
  await browser.runtime.sendMessage({ type: "freegaku-clear" });
  assert.equal(stored.autoSync, false);
  assert.equal(alarms.size, 0);
});
