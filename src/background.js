(function () {
  "use strict";

  const NEW_CARD_TYPE = 0;
  const ANKI_CONNECT_URL = "http://127.0.0.1:8765";
  const ALARM = "freegaku-sync";
  const PERIOD_MINUTES = 30;
  const defaults = { ankiDeck: "Mining", ankiField: "Word", autoSync: false };
  let busy = false;

  function getTokenizer() {
    return new Promise((resolve, reject) => {
      const dicPath = "vendor/kuromoji/dict";
      kuromoji.builder({ dicPath }).build((error, tokenizer) => {
        if (error) {
          reject(error);
        } else {
          resolve(tokenizer);
        }
      });
    });
  }

  function fieldText(value) {
    // Read text from a detached document. Never insert the parsed nodes into a page.
    return new DOMParser().parseFromString(value, "text/html").body.textContent;
  }

  async function requestAnki(action, params) {
    const response = await fetch(ANKI_CONNECT_URL, {
      method: "POST",
      redirect: "error",
      credentials: "omit",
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

  async function readDeck(deck, field) {
    await requestAnki("version");
    const escapedDeck = deck.replace(/[\\"]/g, "\\$&");
    const cardIds = await requestAnki("findCards", { query: `deck:"${escapedDeck}"` });
    if (!Array.isArray(cardIds) || !cardIds.every(Number.isSafeInteger)) {
      throw new Error("AnkiConnect returned an invalid card list.");
    }
    if (cardIds.length === 0) {
      return [];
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
      throw new Error(`No eligible words found in field "${field}".`);
    }
    return Array.from(vocabulary, ([word, interval]) =>
      [word, interval, Array.from(readings.get(word))],
    );
  }

  function source(settings) {
    return {
      deck: typeof settings.ankiDeck === "string" && settings.ankiDeck.trim() || defaults.ankiDeck,
      field: typeof settings.ankiField === "string" && settings.ankiField.trim() || defaults.ankiField,
    };
  }

  async function sync(automatic) {
    if (busy) {
      return { error: "A vocabulary sync is already running." };
    }
    busy = true;
    try {
      const settings = await browser.storage.local.get(defaults);
      if (automatic && settings.autoSync !== true) {
        return;
      }
      const { deck, field } = source(settings);
      const entries = await readDeck(deck, field);
      const current = await browser.storage.local.get({ ...defaults, userWords: null });
      const latest = source(current);
      if (automatic && current.autoSync !== true) {
        return;
      }
      if (deck !== latest.deck || field !== latest.field) {
        return { error: "Deck or field changed. Please import again." };
      }
      if (!entries.length) {
        if (!automatic) {
          return { empty: true, deck };
        }
        throw new Error(`Deck "${deck}" returned no cards. Saved vocabulary kept.`);
      }

      const update = { lastSync: Date.now(), syncError: "" };
      if (JSON.stringify(current.userWords?.entries) !== JSON.stringify(entries)) {
        update.userWords = { entries };
      }
      await browser.storage.local.set(update);
      return { count: entries.length, deck };
    } catch (error) {
      if (automatic) {
        await browser.storage.local.set({ syncError: error.message });
      }
      return { error: error.message };
    } finally {
      busy = false;
    }
  }

  async function clearVocabulary() {
    if (busy) {
      return { error: "A vocabulary sync is running. Try again when it finishes." };
    }
    busy = true;
    try {
      await browser.storage.local.set({ autoSync: false });
      await browser.storage.local.remove(["userWords", "lastSync", "syncError"]);
      return { cleared: true };
    } finally {
      busy = false;
    }
  }

  browser.runtime.onMessage.addListener(function (message, sender) {
    if (sender.url !== browser.runtime.getURL("popup/popup.html")) {
      return;
    }
    if (message?.type === "freegaku-import") {
      return sync(false);
    }
    if (message?.type === "freegaku-clear") {
      return clearVocabulary();
    }
  });

  function schedule(enabled) {
    if (enabled === true) {
      browser.alarms.create(ALARM, { periodInMinutes: PERIOD_MINUTES });
    } else {
      browser.alarms.clear(ALARM);
    }
  }

  browser.alarms.onAlarm.addListener(function (alarm) {
    if (alarm.name === ALARM) {
      return sync(true);
    }
  });
  browser.storage.onChanged.addListener(function (changes, area) {
    if (area === "local" && changes.autoSync && changes.autoSync.oldValue !== changes.autoSync.newValue) {
      schedule(changes.autoSync.newValue);
      if (changes.autoSync.newValue === true) {
        return sync(true);
      }
    }
  });
  browser.storage.local.get({ autoSync: false, lastSync: 0 }).then(function (settings) {
    schedule(settings.autoSync);
    if (settings.autoSync === true && Date.now() - settings.lastSync >= PERIOD_MINUTES * 60000) {
      return sync(true);
    }
  });
})();
