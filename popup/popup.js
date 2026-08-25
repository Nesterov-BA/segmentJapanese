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
  const ANKI_CONNECT_URL = "http://127.0.0.1:8765";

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
    const statusDiv = document.getElementById("statusMessage");
    statusDiv.className = "status info";
    statusDiv.textContent = "⏳ Загрузка слов из Anki...";
    statusDiv.style.display = "block";

    try {
      // 1. Проверяем, доступен ли AnkiConnect
      const versionResponse = await fetch(`${ANKI_CONNECT_URL}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "version",
          version: 6,
        }),
      });

      if (!versionResponse.ok) {
        throw new Error("AnkiConnect не отвечает. Запущен ли Anki?");
      }
      const versionData = await versionResponse.json();
      if (versionData.error) {
        throw new Error(`Ошибка AnkiConnect: ${versionData.error}`);
      }

      // 2. Получаем список всех заметок из колоды "Mining"
      // Используем поисковый запрос Anki: 'deck:"Mining"'
      const findResponse = await fetch(`${ANKI_CONNECT_URL}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "findNotes",
          version: 6,
          params: {
            query: 'deck:"Mining"', // Ищем все заметки в колоде "Mining"
          },
        }),
      });

      const findData = await findResponse.json();
      if (findData.error) {
        // Если колода не найдена, AnkiConnect вернет ошибку
        if (findData.error.includes("deck not found")) {
          throw new Error('Колода "Mining" не найдена в Anki.');
        }
        throw new Error(`Ошибка поиска: ${findData.error}`);
      }

      const noteIds = findData.result;
      if (!noteIds || noteIds.length === 0) {
        statusDiv.className = "status error";
        statusDiv.textContent = '⚠️ В колоде "Mining" нет заметок.';
        return;
      }

      // 3. Получаем детальную информацию о найденных заметках
      const infoResponse = await fetch(`${ANKI_CONNECT_URL}`, {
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
        throw new Error(`Ошибка получения информации: ${infoData.error}`);
      }

      // 4. Извлекаем слова из полей заметок
      // Предполагаем, что слова находятся в поле 'Word' (или 'Слово' - измените под свой шаблон)
      const notes = infoData.result;
      const wordsFromAnki = [];

      notes.forEach((note) => {
        // Проверяем наличие поля 'Word' (название может отличаться!)
        // Если у вас другое поле, измените 'Word' на ваше название
        if (note.fields && note.fields.Word) {
          const word = note.fields.Word.value.trim();
          if (word) {
            wordsFromAnki.push(word);
          }
        }
      });

      if (wordsFromAnki.length === 0) {
        statusDiv.className = "status error";
        statusDiv.textContent =
          '⚠️ В заметках не найдено поле "Word" со словами. Проверьте настройки.';
        return;
      }

      // 5. Сохраняем слова в хранилище расширения
      // Загружаем текущие слова и объединяем с новыми
      const currentRes = await browser.storage.local.get(STORAGE_KEY);
      const currentWords = currentRes[STORAGE_KEY] || [];

      await saveWords([...currentWords, ...wordsFromAnki]);

      statusDiv.className = "status success";
      statusDiv.textContent = `✅ Загружено ${wordsFromAnki.length} слов из колоды "Mining".`;

      // ... (код из предыдущей версии для загрузки слов)
      // В итоге сохраняем слова и обновляем UI
    } catch (error) {
      statusDiv.className = "status error";
      statusDiv.textContent = `❌ ${error.message}`;
    }
  }

  browser.storage.local.get(DEFAULT_SETTINGS).then(function (settings) {
    enabled.checked = settings.enabled !== false;
    showCurrentStatus();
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
  refresh.addEventListener("click", applyToCurrentTab);
  loadButton.addEventListener("click", loadWordsFromAnki);
})();
