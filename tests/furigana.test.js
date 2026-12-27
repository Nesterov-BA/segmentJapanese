const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const script = fs.readFileSync(path.join(__dirname, "..", "src", "furigana.js"), "utf8");
const context = { console };
context.globalThis = context;
vm.createContext(context);
vm.runInContext(script, context);

const helpers = context.LibreFurigana;

assert.strictEqual(helpers.katakanaToHiragana("ニホンゴ"), "にほんご");
assert.strictEqual(helpers.textHasKanji("日本語"), true);
assert.strictEqual(helpers.textHasKanji("かな"), false);

assert.strictEqual(helpers.getTokenBase({ basic_form: "食べる" }), "食べる");
assert.strictEqual(helpers.getTokenBase({ basic_form: "*" }), "");
assert.strictEqual(helpers.tokenNeedsReading({ surface_form: "日本語", reading: "ニホンゴ" }), true);
assert.strictEqual(helpers.tokenNeedsReading({ surface_form: "未知", reading: "*" }), false);

assert.strictEqual(helpers.getVocabularyKey({ surface_form: "食べた", basic_form: "食べる" }), "食べる");
assert.strictEqual(helpers.getVocabularyKey({ surface_form: "未知", basic_form: "*" }), "未知");

const appearance = helpers.readAppearance({ colors: { new: "red", known: "#123456" }, thickness: 40 });
assert.strictEqual(appearance.colors.new, "#C82222");
assert.strictEqual(appearance.colors.known, "#123456");
assert.strictEqual(appearance.thickness, 3);

const invalidModes = helpers.readAppearance({ colorText: "true", underline: 0 });
assert.strictEqual(invalidModes.colorText, false);
assert.strictEqual(invalidModes.underline, true);

const invalidLayout = helpers.readAppearance({ spacing: -1, visible: { known: "false" } });
assert.strictEqual(invalidLayout.spacing, 0.15);
assert.strictEqual(invalidLayout.visible.known, true);
assert.strictEqual(helpers.readAppearance({ spacing: 1 }).spacing, 0.15);
assert.strictEqual(helpers.readAppearance({ spacing: "0" }).spacing, 0.15);
