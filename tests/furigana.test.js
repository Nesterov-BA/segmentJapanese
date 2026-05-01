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

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

assert.strictEqual(helpers.katakanaToHiragana("ニホンゴ"), "にほんご");
assert.strictEqual(helpers.hiraganaToKatakana("にほんご"), "ニホンゴ");
assert.strictEqual(helpers.textHasKanji("日本語"), true);
assert.strictEqual(helpers.textHasKanji("かな"), false);

assert.deepStrictEqual(
  plain(helpers.createRubyPlan("日本語", "ニホンゴ")),
  [{ type: "ruby", text: "日本語", reading: "にほんご" }]
);

assert.deepStrictEqual(
  plain(helpers.createRubyPlan("食べる", "タベル")),
  [
    { type: "ruby", text: "食", reading: "た" },
    { type: "text", text: "べる" }
  ]
);

assert.deepStrictEqual(
  plain(helpers.createRubyPlan("申し込む", "モウシコム")),
  [
    { type: "ruby", text: "申", reading: "もう" },
    { type: "text", text: "し" },
    { type: "ruby", text: "込", reading: "こ" },
    { type: "text", text: "む" }
  ]
);

assert.deepStrictEqual(
  plain(helpers.createRubyPlan("日本語", "ニホンゴ", { readingScript: "katakana" })),
  [{ type: "ruby", text: "日本語", reading: "ニホンゴ" }]
);

assert.deepStrictEqual(
  plain(helpers.createRubyPlan("カタカナ", "カタカナ")),
  [{ type: "text", text: "カタカナ" }]
);

console.log("furigana helpers passed");
