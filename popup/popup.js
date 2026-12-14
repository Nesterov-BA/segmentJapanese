(function () {
  "use strict";

  var DEFAULT_SETTINGS = {
    enabled: true,
  };
  var enabled = document.getElementById("enabled");
  var refresh = document.getElementById("refresh");
  var loadButton = document.getElementById("load");
  var status = document.getElementById("status");
  var FILES = [
    "vendor/kuromoji/kuromoji.js",
    "src/furigana.js",
    "src/content.js",
  ];
  var deckName = "Mining";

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
    });
  }

  function getCurrentTab() {
    return browser.tabs
      .query({ active: true, currentWindow: true })
      .then(function (tabs) {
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
    return browser.tabs
      .insertCSS(tab.id, { file: "src/content.css" })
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
        setStatus(
          error && error.message ? error.message : "Cannot run on this page",
          true,
        );
      });
  }
  const STORAGE_KEY = "userWords";
  const ANKI_KEY = "ankiData";
  const DECK_KEY = "ankiDeck";
  const FIELD_KEY = "ankiField";
  const ANKI_CONNECT_URL = "http://127.0.0.1:8765";
  var deckInput = document.getElementById("deckName");
  var fieldInput = document.getElementById("fieldName");

  // Function to save the Anki settings to storage
  function saveAnkiSettings() {
    browser.storage.local.set({
      [DECK_KEY]: deckInput.value.trim() || "Mining",
      [FIELD_KEY]: fieldInput.value.trim() || "Word",
    });
  }

  // Load Anki settings when popup opens
  function loadAnkiSettings() {
    browser.storage.local
      .get({ [DECK_KEY]: "Mining", [FIELD_KEY]: "Word" })
      .then(function (result) {
        deckInput.value = result[DECK_KEY] || "Mining";
        fieldInput.value = result[FIELD_KEY] || "Word";
      })
      .catch(function (error) {
        console.warn("Could not load Anki settings:", error);
      });
  }

  deckInput.addEventListener("input", saveAnkiSettings);
  fieldInput.addEventListener("input", saveAnkiSettings);

  async function loadWords() {
    const result = await browser.storage.local.get(STORAGE_KEY);
    const words = result[STORAGE_KEY] || [];

    document.getElementById("count").textContent = words.length;
    const container = document.getElementById("wordList");
    container.innerHTML = words
      .map((w) => `<span class="word-tag">${w}</span>`)
      .join("");
  }
  loadWords();

  async function saveWords(words) {
    const clean = [
      ...new Set(
        words.map((w) => w.trim().toLowerCase()).filter((w) => w.length > 0),
      ),
    ];
    await browser.storage.local.set({ [STORAGE_KEY]: clean });
    loadWords();
    notifyTabsToUpdate();
  }
  // --- Загрузка слов из Anki (как раньше) ---
  async function loadWordsFromAnki() {
    console.log("Loading");
    const statusDiv = document.getElementById("statusMessage");
    statusDiv.className = "status info";
    setStatus("loading..", true);
    statusDiv.textContent = "⏳ Loading words from Anki...";
    statusDiv.style.display = "block";

    try {
      // Retrieve deck and field from storage
      const settings = await browser.storage.local.get({
        [DECK_KEY]: "Mining",
        [FIELD_KEY]: "Word",
      });
      const deckName = settings[DECK_KEY];
      const fieldName = settings[FIELD_KEY];

      // 1. Check if AnkiConnect is accessible
      const versionResponse = await fetch(ANKI_CONNECT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "version",
          version: 6,
        }),
      });

      if (!versionResponse.ok) {
        throw new Error("AnkiConnect not responding. Is Anki running?");
      }
      const versionData = await versionResponse.json();
      if (versionData.error) {
        throw new Error(`AnkiConnect error: ${versionData.error}`);
      }

      // 2. Find notes in the chosen deck
      const findResponse = await fetch(ANKI_CONNECT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "findNotes",
          version: 6,
          params: {
            query: `deck:"${deckName}"`,
          },
        }),
      });

      const findData = await findResponse.json();
      if (findData.error) {
        if (findData.error.includes("deck not found")) {
          throw new Error(`Deck "${deckName}" not found in Anki.`);
        }
        throw new Error(`Search error: ${findData.error}`);
      }

      const noteIds = findData.result;
      if (!noteIds || noteIds.length === 0) {
        statusDiv.className = "status error";
        statusDiv.textContent = `⚠️ No notes in deck "${deckName}".`;
        return;
      }

      // 3. Get note details
      const infoResponse = await fetch(ANKI_CONNECT_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "notesInfo",
          version: 6,
          params: {
            notes: noteIds,
          },
        }),
      });

      const infoData = await infoResponse.json();
      if (infoData.error) {
        throw new Error(`Info error: ${infoData.error}`);
      }

      // 4. Extract words from the specified field
      const notes = infoData.result;
      const wordsFromAnki = [];

      notes.forEach((note) => {
        if (note.fields && note.fields[fieldName]) {
          const word = note.fields[fieldName].value.trim();
          if (word) {
            wordsFromAnki.push(word);
          }
        }
      });

      if (wordsFromAnki.length === 0) {
        statusDiv.className = "status error";
        statusDiv.textContent = `⚠️ No words found in field "${fieldName}". Check the field name.`;
        return;
      }

      // 5. Merge with existing user words and save
      const currentRes = await browser.storage.local.get(STORAGE_KEY);
      const currentWords = currentRes[STORAGE_KEY] || [];
      await saveWords([...currentWords, ...wordsFromAnki]);

      statusDiv.className = "status success";
      statusDiv.textContent = `✅ Loaded ${wordsFromAnki.length} words from deck "${deckName}".`;
      setStatus(
        `✅ Loaded ${wordsFromAnki.length} words from deck "${deckName}".`,
        true,
      );
    } catch (error) {
      statusDiv.className = "status error";
      statusDiv.textContent = `❌ ${error.message}`;
    }
  }

  browser.storage.local.get(DEFAULT_SETTINGS).then(function (settings) {
    enabled.checked = settings.enabled !== false;
    showCurrentStatus();
    loadAnkiSettings(); // <-- load Anki settings
  });

  function notifyTabsToUpdate() {
    browser.tabs.query({}).then((tabs) => {
      tabs.forEach((tab) => {
        browser.tabs
          .sendMessage(tab.id, { type: "UPDATE_DICT" })
          .catch(() => {});
      });
    });
  }
  enabled.addEventListener("change", saveSettings);
  // refresh.addEventListener("click", applyToCurrentTab);
  loadButton.addEventListener("click", loadWordsFromAnki);
})();
