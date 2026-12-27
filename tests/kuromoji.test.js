const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");
const vm = require("vm");

class FileXMLHttpRequest {
  open(method, url) {
    this.method = method;
    this.url = url;
  }

  send() {
    try {
      const filePath = this.url.startsWith("file:")
        ? fileURLToPath(this.url)
        : path.resolve(__dirname, "..", this.url);
      const buffer = fs.readFileSync(filePath);
      this.status = 200;
      this.response = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
      this.onload();
    } catch (error) {
      this.status = 404;
      this.statusText = error.message;
      this.onerror(error);
    }
  }
}

const source = fs.readFileSync(path.join(__dirname, "..", "vendor", "kuromoji", "kuromoji.js"), "utf8");
const context = {
  ArrayBuffer,
  console,
  Uint8Array,
  XMLHttpRequest: FileXMLHttpRequest
};
context.window = context;
context.self = context;
context.globalThis = context;
vm.createContext(context, { codeGeneration: { strings: false, wasm: false } });
vm.runInContext(source, context);

const helpersSource = fs.readFileSync(path.join(__dirname, "../src/furigana.js"), "utf8");
vm.runInContext(helpersSource, context);

const dictUrl = "vendor/kuromoji/dict";

new Promise((resolve, reject) => {
  context.kuromoji.builder({ dicPath: dictUrl }).build((error, tokenizer) => {
    if (error) {
      reject(error);
      return;
    }
    resolve(tokenizer);
  });
}).then((tokenizer) => {
  const tokens = tokenizer.tokenize("日本語を食べる");
  const readings = tokens.map((token) => [token.surface_form, token.reading]);
  assert(readings.some(([surface, reading]) => surface === "日本語" && reading === "ニホンゴ"));
  assert(readings.some(([surface, reading]) => surface === "食べる" && reading === "タベル"));
  const readingKey = (word) => {
    const [token] = tokenizer.tokenize(word);
    assert.strictEqual(token.surface_form, word);
    return context.LibreFurigana.getReadingKey(token);
  };
  assert.strictEqual(readingKey("すべて"), readingKey("全て"));
  assert.strictEqual(readingKey("りんご"), readingKey("林檎"));
  console.log("kuromoji dictionary passed");
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
