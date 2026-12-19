(function () {
  "use strict";

  const STORAGE_KEY = "userWords";
  const DECK_KEY = "ankiDeck";
  const FIELD_KEY = "ankiField";
  const NEW_CARD_TYPE = 0;
  const ANKI_CONNECT_URL = "http://127.0.0.1:8765";
  const defaults = { enabled: true, [DECK_KEY]: "Mining", [FIELD_KEY]: "Word" };

  var enabled = document.getElementById("enabled");
  var loadButton = document.getElementById("load");
  var status = document.getElementById("status");
  var importStatus = document.getElementById("statusMessage");
  var deckInput = document.getElementById("deckName");
  var fieldInput = document.getElementById("fieldName");
  var emptyActions = document.getElementById("emptyImportActions");
  var clearButton = document.getElementById("clearVocabulary");
  var cancelButton = document.getElementById("cancelImport");
  var tokenizerPromise;

  const appearanceKey = LibreFurigana.UNDERLINE_KEY;
  const appearanceControls = document.getElementById("appearanceControls");
  const resetAppearance = document.getElementById("resetAppearance");
  const appearanceStatus = document.getElementById("appearanceStatus");
  const thicknessInput = document.getElementById("thickness");
  const thicknessValue = document.getElementById("thicknessValue");
  const swatches = Object.keys(LibreFurigana.readAppearance().colors).map((category) => ({
    category,
    input: document.getElementById("color-" + category),
    sample: document.getElementById("sample-" + category),
  }));
  var appearanceWrite = Promise.resolve();

  function previewAppearance() {
    const colors = Object.fromEntries(swatches.map(({ category, input }) => [category, input.value]));
    const appearance = LibreFurigana.readAppearance({
      colors,
      thickness: Number(thicknessInput.value),
    });
    thicknessValue.textContent = appearance.thickness + " px";
    swatches.forEach(({ category, sample }) => {
      LibreFurigana.styleUnderline(sample, category, appearance);
    });
    return appearance;
  }

  function showAppearance(appearance) {
    swatches.forEach(({ category, input }) => {
      input.value = appearance.colors[category].toLowerCase();
    });
    thicknessInput.value = String(appearance.thickness);
    previewAppearance();
  }

  function saveAppearance() {
    const appearance = previewAppearance();
    appearanceWrite = appearanceWrite.then(async function () {
      await saveSettings({ [appearanceKey]: appearance });
      appearanceStatus.textContent = "";
    }).catch(function (error) {
      appearanceStatus.textContent = "Could not save underline settings: " + error.message;
    });
    return appearanceWrite;
  }

  swatches.map(({ input }) => input).concat(thicknessInput).forEach(function (input) {
    input.addEventListener("input", previewAppearance);
    input.addEventListener("change", saveAppearance);
  });
  resetAppearance.addEventListener("click", function () {
    showAppearance(LibreFurigana.readAppearance());
    return saveAppearance();
  });

  function getTokenizer() {
    if (!tokenizerPromise) {
      tokenizerPromise = new Promise((resolve, reject) => {
        kuromoji.builder({ dicPath: "../vendor/kuromoji/dict" }).build((error, tokenizer) => {
          if (error) {
            reject(error);
          } else {
            resolve(tokenizer);
          }
        });
      }).catch((error) => {
        tokenizerPromise = null;
        throw error;
      });
    }
    return tokenizerPromise;
  }

  function fieldText(value) {
    const template = document.createElement("template");
    template.innerHTML = value;
    return template.content.textContent;
  }

  function showImportStatus(message, kind) {
    importStatus.textContent = message;
    importStatus.className = "status " + kind;
  }

  function reportSettingsError(error) {
    status.textContent = "Could not access settings: " + error.message;
  }

  function saveSettings(values) {
    return browser.storage.local.set(values);
  }

  function describeStatus(details) {
    if (!details) {
      return "Not active on this page";
    }
    if (!details.enabled) {
      return "Disabled";
    }
    if (details.lastError) {
      return "Error: " + details.lastError;
    }
    if (details.tokenizer === "loading") {
      return "Loading dictionary";
    }
    if (details.tokenizer === "ready") {
      return "Active: " + details.annotationCount + " highlighted words";
    }
    return "Loaded";
  }

  async function showCurrentStatus() {
    try {
      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      const details = tabs[0] && await browser.tabs.sendMessage(tabs[0].id, {
        type: "libre-furigana-status",
      });
      status.textContent = describeStatus(details);
    } catch (error) {
      status.textContent = "Not active on this page";
    }
  }

  async function requestAnki(action, params) {
    const response = await fetch(ANKI_CONNECT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, version: 6, params }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      throw new Error("AnkiConnect returned HTTP " + response.status);
    }
    const data = await response.json();
    if (data.error) {
      throw new Error(String(data.error));
    }
    return data.result;
  }

  async function loadWordsFromAnki() {
    loadButton.disabled = true;
    showImportStatus("Loading words from Anki…", "info");
    const deck = deckInput.value.trim() || defaults[DECK_KEY];
    const field = fieldInput.value.trim() || defaults[FIELD_KEY];

    try {
      await requestAnki("version");
      const escapedDeck = deck.replace(/[\\"]/g, "\\$&");
      const cardIds = await requestAnki("findCards", { query: `deck:"${escapedDeck}"` });
      if (!Array.isArray(cardIds) || !cardIds.every(Number.isSafeInteger)) {
        throw new Error("AnkiConnect returned an invalid card list.");
      }
      if (cardIds.length === 0) {
        showImportStatus(`Deck "${deck}" returned no cards. Clear the saved vocabulary or cancel the import.`, "warning");
        emptyActions.hidden = false;
        return;
      }

      const tokenizer = await getTokenizer();
      const vocabulary = new Map();
      const fieldTokens = new Map();
      const readings = new Map();
      for (let start = 0; start < cardIds.length; start += 250) {
        const ids = cardIds.slice(start, start + 250);
        const cards = await requestAnki("cardsInfo", { cards: ids });
        if (!Array.isArray(cards) || cards.length !== ids.length ||
            cards.some((card) => !card || !Number.isFinite(card.interval) ||
              !Number.isInteger(card.type) || !card.fields)) {
          throw new Error("AnkiConnect returned invalid card details.");
        }

        for (const card of cards) {
          const value = card.fields[field]?.value;
          if (typeof value !== "string" || !value.trim()) {
            continue;
          }
          if (!fieldTokens.has(value)) {
            const tokens = tokenizer.tokenize(fieldText(value));
            fieldTokens.set(value, tokens.filter(LibreFurigana.tokenNeedsReading)
              .map((token) => ({
                word: LibreFurigana.getVocabularyKey(token),
                reading: LibreFurigana.getReadingKey(token),
              })));
          }
          // Negative Anki intervals are learning steps measured in seconds.
          const interval = Math.max(0, card.interval);
          for (const { word, reading } of fieldTokens.get(value)) {
            if (!readings.has(word)) {
              readings.set(word, new Set());
            }
            if (reading) {
              readings.get(word).add(reading);
            }
            if (card.type !== NEW_CARD_TYPE) {
              vocabulary.set(word, Math.max(vocabulary.get(word) ?? 0, interval));
            } else if (!vocabulary.has(word)) {
              vocabulary.set(word, null);
            }
          }
        }
      }

      if (vocabulary.size === 0) {
        showImportStatus(`No eligible words found in field "${field}".`, "error");
        return;
      }

      const entries = Array.from(vocabulary, ([word, interval]) =>
        [word, interval, Array.from(readings.get(word))],
      );
      await browser.storage.local.set({ [STORAGE_KEY]: { entries } });
      showImportStatus(`Loaded ${vocabulary.size} words from deck "${deck}".`, "success");
    } catch (error) {
      showImportStatus("Could not import from Anki: " + error.message, "error");
    } finally {
      loadButton.disabled = !emptyActions.hidden;
    }
  }

  enabled.addEventListener("change", async function () {
    try {
      await saveSettings({ enabled: enabled.checked });
      showCurrentStatus();
    } catch (error) {
      reportSettingsError(error);
    }
  });
  [deckInput, fieldInput].forEach(function (input) {
    input.addEventListener("input", function () {
      saveSettings({
        [DECK_KEY]: deckInput.value.trim() || defaults[DECK_KEY],
        [FIELD_KEY]: fieldInput.value.trim() || defaults[FIELD_KEY],
      }).catch(reportSettingsError);
    });
  });
  loadButton.addEventListener("click", loadWordsFromAnki);
  cancelButton.addEventListener("click", function () {
    emptyActions.hidden = true;
    loadButton.disabled = false;
    showImportStatus("Import canceled. Saved vocabulary kept.", "info");
  });
  clearButton.addEventListener("click", async function () {
    clearButton.disabled = true;
    cancelButton.disabled = true;
    try {
      await browser.storage.local.remove(STORAGE_KEY);
      emptyActions.hidden = true;
      loadButton.disabled = false;
      showImportStatus("Saved vocabulary cleared.", "success");
    } catch (error) {
      showImportStatus("Could not clear vocabulary: " + error.message, "error");
    } finally {
      clearButton.disabled = false;
      cancelButton.disabled = false;
    }
  });

  browser.storage.local.get({ ...defaults, [appearanceKey]: null }).then(function (settings) {
    enabled.checked = settings.enabled !== false;
    deckInput.value = settings[DECK_KEY] || defaults[DECK_KEY];
    fieldInput.value = settings[FIELD_KEY] || defaults[FIELD_KEY];
    showAppearance(LibreFurigana.readAppearance(settings[appearanceKey]));
    appearanceControls.disabled = false;
    resetAppearance.disabled = false;
    showCurrentStatus();
  }).catch(reportSettingsError);
})();
