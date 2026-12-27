(function () {
  "use strict";

  const DECK_KEY = "ankiDeck";
  const FIELD_KEY = "ankiField";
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
  const autoSync = document.getElementById("autoSync");
  const syncStatus = document.getElementById("syncStatus");
  const wordTotal = document.getElementById("wordTotal");
  let statusTimer;

  const appearanceKey = LibreFurigana.UNDERLINE_KEY;
  const appearanceControls = document.getElementById("appearanceControls");
  const resetAppearance = document.getElementById("resetAppearance");
  const appearanceStatus = document.getElementById("appearanceStatus");
  const paletteInput = document.getElementById("palette");
  const palettePreview = document.getElementById("palettePreview");
  const palettes = {
    Freegaku: { colors: LibreFurigana.readAppearance().colors },
    "Gruvbox Dark": {
      tone: "dark",
      colors: { new: "#fb4934", learning: "#fabd2f", known: "#b8bb26", unknown: "#a89984" },
    },
    "Gruvbox Light": {
      tone: "light",
      colors: { new: "#9d0006", learning: "#af3a03", known: "#79740e", unknown: "#7c6f64" },
    },
    Nord: {
      tone: "dark",
      colors: { new: "#bf616a", learning: "#ebcb8b", known: "#a3be8c", unknown: "#81a1c1" },
    },
    Dracula: {
      tone: "dark",
      colors: { new: "#ff5555", learning: "#ffb86c", known: "#50fa7b", unknown: "#bd93f9" },
    },
    "Catppuccin Mocha": {
      tone: "dark",
      colors: { new: "#f38ba8", learning: "#f9e2af", known: "#a6e3a1", unknown: "#9399b2" },
    },
    "Catppuccin Latte": {
      tone: "light",
      colors: { new: "#d20f39", learning: "#df8e1d", known: "#40a02b", unknown: "#6c6f85" },
    },
    Solarized: {
      tone: "light",
      colors: { new: "#dc322f", learning: "#b58900", known: "#859900", unknown: "#657b83" },
    },
  };
  const paletteNames = Object.keys(palettes);
  let customColors;
  function addPaletteOption(name) {
    const option = document.createElement("option");
    option.textContent = name;
    paletteInput.appendChild(option);
    return option;
  }
  paletteNames.forEach(addPaletteOption);
  const customOption = addPaletteOption("Custom");

  const colorTextInput = document.getElementById("colorText");
  const underlineInput = document.getElementById("underline");
  const thicknessInput = document.getElementById("thickness");
  const thicknessValue = document.getElementById("thicknessValue");
  const spacingInput = document.getElementById("spacing");
  const spacingValue = document.getElementById("spacingValue");
  const swatches = Object.keys(palettes.Freegaku.colors).map((category) => ({
    category,
    input: document.getElementById("color-" + category),
    visible: document.getElementById("visible-" + category),
    stats: document.getElementById("stats-" + category),
    sample: document.getElementById("sample-" + category),
  }));
  var appearanceWrite = Promise.resolve();

  function setColors(colors) {
    swatches.forEach(({ category, input }) => {
      input.value = colors[category].toLowerCase();
    });
  }

  function previewAppearance() {
    const colors = Object.fromEntries(swatches.map(({ category, input }) => [category, input.value]));
    const appearance = LibreFurigana.readAppearance({
      colors,
      visible: Object.fromEntries(swatches.map(({ category, visible }) => [category, visible.checked])),
      spacing: Number(spacingInput.value),
      colorText: colorTextInput.checked,
      underline: underlineInput.checked,
      thickness: Number(thicknessInput.value),
    });
    const preset = paletteNames.find((name) => swatches.every(({ category }) =>
      palettes[name].colors[category].toLowerCase() === appearance.colors[category].toLowerCase()
    ));
    paletteInput.value = preset || "Custom";
    customOption.disabled = Boolean(preset && !customColors);
    palettePreview.dataset.tone = palettes[preset]?.tone || "";
    thicknessInput.disabled = !appearance.underline;
    thicknessValue.textContent = appearance.thickness + " px";
    spacingValue.textContent = appearance.spacing + " em";
    swatches.forEach(({ category, sample }) => {
      LibreFurigana.styleHighlight(sample, category, appearance);
    });
    return appearance;
  }

  function showAppearance(appearance) {
    colorTextInput.checked = appearance.colorText;
    underlineInput.checked = appearance.underline;
    setColors(appearance.colors);
    swatches.forEach(({ category, visible }) => {
      visible.checked = appearance.visible[category];
    });
    spacingInput.value = String(appearance.spacing);
    thicknessInput.value = String(appearance.thickness);
    previewAppearance();
  }

  function saveAppearance(event) {
    const appearance = previewAppearance();
    if (paletteInput.value === "Custom") {
      customColors = appearance.colors;
    } else if (customColors) {
      appearance.customColors = customColors;
    }
    appearanceWrite = appearanceWrite.then(async function () {
      await saveSettings({ [appearanceKey]: appearance });
      appearanceStatus.textContent = "";
      if (!event || event.target.type === "checkbox") {
        refreshStatus();
      }
    }).catch(function (error) {
      appearanceStatus.textContent = "Could not save highlighting settings: " + error.message;
    });
    return appearanceWrite;
  }

  paletteInput.addEventListener("change", function (event) {
    setColors(paletteInput.value === "Custom" ? customColors : palettes[paletteInput.value].colors);
    return saveAppearance(event);
  });

  const appearanceInputs = [
    colorTextInput, underlineInput, thicknessInput, spacingInput,
    ...swatches.flatMap(({ input, visible }) => [input, visible]),
  ];
  appearanceInputs.forEach(function (input) {
    input.addEventListener("input", previewAppearance);
    input.addEventListener("change", saveAppearance);
  });
  resetAppearance.addEventListener("click", function () {
    showAppearance(LibreFurigana.readAppearance());
    return saveAppearance();
  });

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

  function wordCount(count) {
    return count.toLocaleString() + (count === 1 ? " word" : " words");
  }

  function describeStatus(details) {
    if (!details) {
      return "Not active on this page";
    }
    if (!details.enabled) {
      return "Disabled";
    }
    if (!colorTextInput.checked && !underlineInput.checked) {
      return "Highlighting off";
    }
    if (details.lastError) {
      return "Error: " + details.lastError;
    }
    if (details.hasVocabulary === false) {
      return "Import vocabulary to start";
    }
    if (details.tokenizer === "loading" || details.scanning) {
      return "Analyzing page…";
    }
    if (details.tokenizer === "ready") {
      return "Active: " + wordCount(details.annotationCount) + " highlighted";
    }
    return "Loaded";
  }

  function refreshStatus() {
    clearTimeout(statusTimer);
    statusTimer = setTimeout(showCurrentStatus, 150);
  }

  function showStatistics(counts) {
    const total = swatches.reduce((sum, { category }) => sum + (counts?.[category] || 0), 0);
    wordTotal.textContent = counts ? wordCount(total) + " on page" : "Page stats";
    swatches.forEach(({ category, stats }) => {
      const count = counts?.[category] || 0;
      const percent = total ? (100 * count / total).toFixed(1) : "0.0";
      stats.textContent = counts ? count.toLocaleString() + " · " + percent + "%" : "—";
    });
  }

  async function showCurrentStatus() {
    let details;
    try {
      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      details = tabs[0] && await browser.tabs.sendMessage(tabs[0].id, {
        type: "libre-furigana-status",
      }, { frameId: 0 });
    } catch (error) {
      // Firefox restricts messaging on some tabs.
    }
    status.textContent = describeStatus(details);
    const active = details?.enabled && details.hasVocabulary && (colorTextInput.checked || underlineInput.checked);
    showStatistics(active && !details.lastError ? details.counts : null);
    if (active && details.scanning) {
      refreshStatus();
    }
  }

  function showSyncStatus(settings) {
    autoSync.checked = settings.autoSync === true;
    const error = autoSync.checked && typeof settings.syncError === "string" && settings.syncError;
    const last = Number.isFinite(settings.lastSync) ? "Last sync " + new Date(settings.lastSync).toLocaleString() : "";
    syncStatus.className = error ? "error" : "";
    syncStatus.textContent = [last, error && "Auto-sync failed: " + error].filter(Boolean).join(" · ");
  }

  const syncDefaults = { autoSync: false, lastSync: null, syncError: "" };
  browser.storage.onChanged.addListener(function (changes, area) {
    if (area !== "local") {
      return;
    }
    if (changes.autoSync || changes.lastSync || changes.syncError) {
      browser.storage.local.get(syncDefaults).then(showSyncStatus).catch(reportSettingsError);
    }
    if (changes.userWords) {
      refreshStatus();
    }
  });

  autoSync.addEventListener("change", async function () {
    autoSync.disabled = true;
    try {
      await saveSettings({ autoSync: autoSync.checked, syncError: "" });
    } catch (error) {
      autoSync.checked = !autoSync.checked;
      reportSettingsError(error);
    } finally {
      autoSync.disabled = false;
    }
  });

  async function loadWordsFromAnki() {
    loadButton.disabled = true;
    showImportStatus("Loading words from Anki…", "info");
    try {
      await saveSource();
      const result = await browser.runtime.sendMessage({ type: "freegaku-import" });
      if (result.error) {
        throw new Error(result.error);
      }
      if (result.empty) {
        showImportStatus(`Deck "${result.deck}" returned no cards. Clear the saved vocabulary or cancel the import.`, "warning");
        emptyActions.hidden = false;
      } else {
        showImportStatus(`Loaded ${wordCount(result.count)} from deck "${result.deck}".`, "success");
      }
    } catch (error) {
      showImportStatus("Could not import from Anki: " + error.message, "error");
    } finally {
      loadButton.disabled = !emptyActions.hidden;
    }
  }

  function saveSource() {
    return saveSettings({
      [DECK_KEY]: deckInput.value.trim() || defaults[DECK_KEY],
      [FIELD_KEY]: fieldInput.value.trim() || defaults[FIELD_KEY],
    });
  }

  enabled.addEventListener("change", async function () {
    try {
      await saveSettings({ enabled: enabled.checked });
      refreshStatus();
    } catch (error) {
      reportSettingsError(error);
    }
  });
  [deckInput, fieldInput].forEach(function (input) {
    input.addEventListener("input", function () {
      saveSource().catch(reportSettingsError);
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
      const result = await browser.runtime.sendMessage({ type: "freegaku-clear" });
      if (result.error) {
        throw new Error(result.error);
      }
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

  browser.storage.local.get({ ...defaults, ...syncDefaults, [appearanceKey]: null }).then(function (settings) {
    showSyncStatus(settings);
    autoSync.disabled = false;
    enabled.checked = settings.enabled !== false;
    deckInput.value = settings[DECK_KEY] || defaults[DECK_KEY];
    fieldInput.value = settings[FIELD_KEY] || defaults[FIELD_KEY];
    const saved = settings[appearanceKey];
    if (saved?.customColors) {
      customColors = LibreFurigana.readAppearance({ colors: saved.customColors }).colors;
    }
    const appearance = LibreFurigana.readAppearance(saved);
    showAppearance(appearance);
    if (paletteInput.value === "Custom") {
      customColors = appearance.colors;
    }
    appearanceControls.disabled = false;
    resetAppearance.disabled = false;
    showCurrentStatus();
  }).catch(reportSettingsError);
})();
