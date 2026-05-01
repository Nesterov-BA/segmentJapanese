(function () {
  "use strict";

  var DEFAULT_SETTINGS = {
    enabled: true,
    readingScript: "hiragana"
  };
  var enabled = document.getElementById("enabled");
  var readingScript = document.getElementById("readingScript");
  var refresh = document.getElementById("refresh");
  var status = document.getElementById("status");
  var FILES = [
    "vendor/kuromoji/kuromoji.js",
    "src/furigana.js",
    "src/content.js"
  ];

  function setStatus(text, keep) {
    status.textContent = text;
    if (!keep) {
      window.setTimeout(function () {
        if (status.textContent === text) {
          status.textContent = "";
        }
      }, 1500);
    }
  }

  function saveSettings() {
    browser.storage.local.set({
      enabled: enabled.checked,
      readingScript: readingScript.value
    });
  }

  function getCurrentTab() {
    return browser.tabs.query({ active: true, currentWindow: true }).then(function (tabs) {
      if (!tabs[0]) {
        throw new Error("no active tab");
      }
      return tabs[0];
    });
  }

  function describeStatus(details) {
    if (!details) {
      return "Not active on this page";
    }
    if (details.lastError) {
      return "Error: " + details.lastError;
    }
    if (details.rubyElements > 0) {
      return "Active: " + details.rubyElements + " readings";
    }
    if (details.tokenizer === "loading") {
      return "Loading dictionary";
    }
    if (details.tokenizer === "ready") {
      return "Active: no readings added";
    }
    return "Loaded";
  }

  function sendToTab(tab, type) {
    return browser.tabs.sendMessage(tab.id, { type: type });
  }

  function showCurrentStatus() {
    return getCurrentTab()
      .then(function (tab) {
        return sendToTab(tab, "libre-furigana-status");
      })
      .then(function (details) {
        setStatus(describeStatus(details), true);
      })
      .catch(function () {
        setStatus("Not active on this page", true);
      });
  }

  function injectIntoTab(tab) {
    return browser.tabs.insertCSS(tab.id, { file: "src/content.css" })
      .catch(function () {
        return null;
      })
      .then(function () {
        return FILES.reduce(function (chain, file) {
          return chain.then(function () {
            return browser.tabs.executeScript(tab.id, { file: file });
          });
        }, Promise.resolve());
      });
  }

  function applyToCurrentTab() {
    setStatus("Applying", true);
    getCurrentTab()
      .then(function (tab) {
        return injectIntoTab(tab).then(function () {
          return sendToTab(tab, "libre-furigana-refresh");
        });
      })
      .then(function (details) {
        setStatus(describeStatus(details), true);
        window.setTimeout(showCurrentStatus, 800);
      })
      .catch(function (error) {
        setStatus(error && error.message ? error.message : "Cannot run on this page", true);
      });
  }

  browser.storage.local.get(DEFAULT_SETTINGS).then(function (settings) {
    enabled.checked = settings.enabled !== false;
    readingScript.value = settings.readingScript === "katakana" ? "katakana" : "hiragana";
    showCurrentStatus();
  });

  enabled.addEventListener("change", saveSettings);
  readingScript.addEventListener("change", saveSettings);
  refresh.addEventListener("click", applyToCurrentTab);
})();
