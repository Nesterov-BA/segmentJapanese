const fs = require("fs");
const path = require("path");
const { chromium } = require("/Users/kratz/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");

const root = path.join(__dirname, "..");
const extensionOrigin = "https://libre-furigana.test/";
const scriptFiles = [
  "vendor/kuromoji/kuromoji.js",
  "src/furigana.js",
  "src/content.js"
];

function contentType(filePath) {
  if (filePath.endsWith(".gz")) {
    return "application/gzip";
  }
  if (filePath.endsWith(".js")) {
    return "text/javascript; charset=utf-8";
  }
  return "application/octet-stream";
}

(async () => {
  let browser;

  try {
    browser = await chromium.launch({
      executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    });
    const page = await browser.newPage();

    await page.route(`${extensionOrigin}**`, async (route) => {
      const url = new URL(route.request().url());
      const filePath = path.join(root, decodeURIComponent(url.pathname.slice(1)));

      if (!filePath.startsWith(root) || !fs.existsSync(filePath)) {
        await route.fulfill({ status: 404, body: "" });
        return;
      }

      await route.fulfill({
        status: 200,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Content-Type": contentType(filePath)
        },
        body: fs.readFileSync(filePath)
      });
    });

    page.on("console", (message) => {
      if (message.type() === "error") {
        console.error(message.text());
      }
    });

    await page.goto("https://www.library.tama.tokyo.jp", {
      waitUntil: "domcontentloaded",
      timeout: 30000
    });

    await page.addScriptTag({
      content: `
        window.browser = {
          runtime: {
            getURL: function (resourcePath) {
              return ${JSON.stringify(extensionOrigin)} + resourcePath;
            },
            onMessage: { addListener: function () {} }
          },
          storage: {
            local: { get: function (defaults) { return Promise.resolve(defaults); } },
            onChanged: { addListener: function () {} }
          }
        };
      `
    });

    for (const file of scriptFiles) {
      await page.addScriptTag({ path: path.join(root, file) });
    }

    await page.waitForFunction(() => document.querySelectorAll("ruby.libre-furigana").length > 20, null, {
      timeout: 20000
    });

    const result = await page.evaluate(() => ({
      count: document.querySelectorAll("ruby.libre-furigana").length,
      sample: Array.from(document.querySelectorAll("ruby.libre-furigana")).slice(0, 12).map((ruby) => ruby.textContent)
    }));

    console.log(JSON.stringify(result, null, 2));
  } finally {
    if (browser) {
      await browser.close();
    }
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
