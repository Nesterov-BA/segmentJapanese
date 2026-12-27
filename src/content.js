(function () {
  "use strict";

  var root = typeof globalThis !== "undefined" ? globalThis : window;
  var VERSION = "1.0";
  var DICTIONARY_PATH_MARKER = "__libre_furigana_dict__";

  if (root.__libreFuriganaLoaded && root.__libreFuriganaVersion === VERSION) {
    return;
  }
  root.__libreFuriganaLoaded = true;
  root.__libreFuriganaVersion = VERSION;

  const STORAGE_KEY = "userWords";
  const ANNOTATION_SELECTOR = "span.libre-furigana-highlight[data-libre-furigana-ignore]";
  var vocabulary = null;
  var appearance;
  var api = typeof browser !== "undefined" ? browser : null;
  var helpers = root.LibreFurigana || window.LibreFurigana;
  var analyzer = root.kuromoji || window.kuromoji;
  var DEFAULT_SETTINGS = {
    enabled: true,
  };
  var SKIP_SELECTOR = [
    "ruby",
    // "span",
    "rt",
    "rp",
    "script",
    "style",
    "noscript",
    "textarea",
    "input",
    "select",
    "option",
    "pre",
    "code",
    "kbd",
    "samp",
    "svg",
    "math",
    "canvas",
    "iframe",
    "[contenteditable='']",
    "[contenteditable='true']",
    "[data-libre-furigana-ignore]",
  ].join(",");

  var settings = Object.assign({}, DEFAULT_SETTINGS);
  var tokenizer = null;
  var tokenizerPromise = null;
  var observer = null;
  var pendingRoots = new Set();
  var scheduled = false;
  var processing = false;
  var scanGeneration = 0;
  var state = {
    version: VERSION,
    loaded: true,
    enabled: true,
    tokenizer: "not-started",
    lastError: "",
    lastRun: "",
    textNodesChanged: 0,
    url: window.location.href,
  };

  function rewriteDictionaryUrl(url) {
    var marker = DICTIONARY_PATH_MARKER + "/";
    var text = String(url || "");
    var markerIndex = text.indexOf(marker);

    if (markerIndex < 0) {
      return url;
    }

    var filename = text.slice(markerIndex + marker.length).split(/[?#]/)[0];
    return api.runtime.getURL("vendor/kuromoji/dict/" + filename);
  }

  function withDictionaryUrlRewrite(work) {
    var OriginalXMLHttpRequest = root.XMLHttpRequest;

    if (!OriginalXMLHttpRequest) {
      return work();
    }

    root.XMLHttpRequest = function LibreFuriganaXMLHttpRequest() {
      var request = new OriginalXMLHttpRequest();
      var originalOpen = request.open;

      request.open = function (method, url) {
        var args = Array.prototype.slice.call(arguments);
        args[1] = rewriteDictionaryUrl(url);
        return originalOpen.apply(request, args);
      };

      return request;
    };

    return work().finally(function () {
      root.XMLHttpRequest = OriginalXMLHttpRequest;
    });
  }

  function stringifyError(error) {
    if (!error) {
      return "";
    }
    if (typeof error === "string") {
      return error;
    }
    return error.message || error.name || String(error);
  }

  function setError(message, error) {
    state.lastError = error ? message + ": " + stringifyError(error) : message;
    console.error("Libre Furigana: " + state.lastError);
  }

  function clearError() {
    state.lastError = "";
  }

  function getStatus() {
    const counts = { new: 0, learning: 0, known: 0, unknown: 0 };
    let annotationCount = 0;
    document.querySelectorAll(ANNOTATION_SELECTOR).forEach(function (span) {
      const category = span.dataset.libreFuriganaCategory;
      if (Object.hasOwn(counts, category)) {
        counts[category] += 1;
        if (appearance?.visible[category]) {
          annotationCount += 1;
        }
      }
    });
    return Object.assign({}, state, {
      counts,
      annotationCount,
      scanning: processing || scheduled,
      hasVocabulary: vocabulary !== null,
    });
  }

  function ensureTokenizer() {
    if (tokenizer) {
      return Promise.resolve(tokenizer);
    }

    if (!tokenizerPromise) {
      state.tokenizer = "loading";
      tokenizerPromise = withDictionaryUrlRewrite(function () {
        return new Promise(function (resolve, reject) {
          if (!api || !api.runtime || !api.runtime.getURL) {
            reject(new Error("extension API is not available"));
            return;
          }
          if (!analyzer || !analyzer.builder) {
            reject(new Error("kuromoji.js is not available"));
            return;
          }

          analyzer
            .builder({ dicPath: DICTIONARY_PATH_MARKER })
            .build(function (error, builtTokenizer) {
              if (error) {
                reject(error);
                return;
              }
              tokenizer = builtTokenizer;
              state.tokenizer = "ready";
              clearError();
              resolve(builtTokenizer);
            });
        });
      });
    }

    return tokenizerPromise;
  }

  function parentElementFor(node) {
    if (!node) {
      return null;
    }
    return node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  }

  function shouldSkipElement(element) {
    if (!element) {
      return true;
    }
    if (element.closest(SKIP_SELECTOR)) {
      return true;
    }
    return Boolean(element.isContentEditable);
  }

  function shouldSkipTextNode(node) {
    var text = node.nodeValue || "";
    if (!helpers.textHasJapanese(text)) {
      return true;
    }
    return shouldSkipElement(parentElementFor(node));
  }

  function collectTextNodes(root) {
    var nodes = [];

    if (root.nodeType === Node.TEXT_NODE) {
      if (!shouldSkipTextNode(root)) {
        nodes.push(root);
      }
      return nodes;
    }

    if (root.nodeType !== Node.ELEMENT_NODE || shouldSkipElement(root)) {
      return nodes;
    }

    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        return shouldSkipTextNode(node)
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT;
      },
    });

    var node = walker.nextNode();
    while (node) {
      nodes.push(node);
      node = walker.nextNode();
    }

    return nodes;
  }

  function processTextNode(node) {
    if (!node.isConnected || shouldSkipTextNode(node)) {
      return;
    }

    var text = node.nodeValue || "";
    var tokens = tokenizer.tokenize(text);
    if (!tokens.some(helpers.tokenNeedsReading)) {
      return;
    }

    var fragment = helpers.createAnnotatedFragment(
      document,
      text,
      tokens,
      vocabulary,
      appearance,
    );
    if (fragment) {
      state.textNodesChanged += 1;
      node.replaceWith(fragment);
    }
  }

  function processRoot(root) {
    collectTextNodes(root).forEach(processTextNode);
  }

  function canHighlight() {
    return settings.enabled && vocabulary !== null && (appearance.underline || appearance.colorText);
  }

  function scheduleRoot(root) {
    if (!root || !canHighlight()) {
      return;
    }

    var candidate = root.nodeType === Node.TEXT_NODE ? root.parentNode : root;
    if (
      !candidate ||
      candidate.nodeType !== Node.ELEMENT_NODE ||
      shouldSkipElement(candidate)
    ) {
      return;
    }

    pendingRoots.add(candidate);
    if (!scheduled) {
      scheduled = true;
      window.setTimeout(processPendingRoots, 75);
    }
  }

  function processPendingRoots() {
    scheduled = false;
    if (processing || !canHighlight() || pendingRoots.size === 0) {
      return;
    }

    processing = true;
    var generation = scanGeneration;
    var roots = Array.from(pendingRoots);
    pendingRoots.clear();

    ensureTokenizer()
      .then(function () {
        if (!canHighlight() || generation !== scanGeneration) {
          return;
        }
        roots.forEach(function (root) {
          if (root.isConnected) {
            processRoot(root);
          }
        });
        state.lastRun = new Date().toISOString();
      })
      .catch(function (error) {
        tokenizerPromise = null;
        state.tokenizer = "error";
        setError("could not load the tokenizer", error);
      })
      .finally(function () {
        processing = false;
        if (!scheduled && pendingRoots.size > 0 && canHighlight()) {
          scheduled = true;
          window.setTimeout(processPendingRoots, 75);
        }
      });
  }

  function removeAnnotations(root) {
    if (!root) {
      return;
    }

    var parents = new Set();
    root.querySelectorAll(ANNOTATION_SELECTOR).forEach(function (span) {
      parents.add(span.parentNode);
      span.replaceWith(document.createTextNode(span.textContent));
    });
    parents.forEach(function (parent) {
      parent.normalize();
    });
  }

  function handleMutations(mutations) {
    if (!canHighlight()) {
      return;
    }

    mutations.forEach(function (mutation) {
      if (mutation.type === "characterData") {
        scheduleRoot(mutation.target);
        return;
      }

      Array.from(mutation.addedNodes).forEach(function (node) {
        scheduleRoot(node);
      });
    });
  }

  function watchDocument() {
    if (observer || !document.body) {
      return;
    }

    observer = new MutationObserver(handleMutations);
    observer.observe(document.body, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  function reprocessPage() {
    scanGeneration += 1;
    pendingRoots.clear();
    removeAnnotations(document.body);
    scheduleRoot(document.body);
  }

  function watchMessages() {
    if (!api || !api.runtime || !api.runtime.onMessage) {
      return;
    }

    api.runtime.onMessage.addListener(function (message) {
      if (!message || message.type !== "libre-furigana-refresh") {
        if (message && message.type === "libre-furigana-status") {
          return Promise.resolve(getStatus());
        }
        return undefined;
      }
      if (settings.enabled) {
        reprocessPage();
      }
      return Promise.resolve(getStatus());
    });
  }

  function watchSettings() {
    if (!api || !api.storage || !api.storage.onChanged) {
      return;
    }

    api.storage.onChanged.addListener(function (changes, areaName) {
      if (areaName !== "local") {
        return;
      }

      var wasHighlighting = canHighlight();
      if (changes.enabled) {
        settings.enabled = changes.enabled.newValue !== false;
        state.enabled = settings.enabled;
      }

      if (changes[STORAGE_KEY]) {
        vocabulary = readVocabulary(changes[STORAGE_KEY].newValue);
      }

      if (changes[helpers.UNDERLINE_KEY]) {
        appearance = helpers.readAppearance(changes[helpers.UNDERLINE_KEY].newValue);
      }

      if (wasHighlighting !== canHighlight() || changes[STORAGE_KEY]) {
        reprocessPage();
      } else if (changes[helpers.UNDERLINE_KEY] && canHighlight()) {
        document.querySelectorAll(ANNOTATION_SELECTOR).forEach(function (span) {
          helpers.styleWord(span, span.dataset.libreFuriganaCategory, appearance);
        });
      }
    });
  }

  function readVocabulary(value) {
    if (!value || !Array.isArray(value.entries)) {
      return null;
    }
    const words = new Map();
    const readings = new Map();
    for (const entry of value.entries) {
      if (!Array.isArray(entry) || typeof entry[0] !== "string" ||
          (entry[1] !== null && !Number.isFinite(entry[1]))) {
        continue;
      }
      const [word, interval, readingKeys] = entry;
      words.set(word, interval);
      if (Array.isArray(readingKeys)) {
        for (const reading of readingKeys) {
          if (typeof reading !== "string" || !reading) {
            continue;
          }
          if (!readings.has(reading)) {
            readings.set(reading, word);
          } else if (readings.get(reading) !== word) {
            readings.set(reading, null);
          }
        }
      }
    }
    return { words, readings };
  }

  function start() {
    watchMessages();

    if (!helpers) {
      setError("helper script did not load");
      return;
    }
    if (!analyzer) {
      setError("kuromoji.js did not load");
      return;
    }
    if (!document.body) {
      setError("document body is not available");
      return;
    }

    var defaults = {
      enabled: DEFAULT_SETTINGS.enabled,
      [STORAGE_KEY]: null,
      [helpers.UNDERLINE_KEY]: null,
    };
    var stored = api && api.storage
      ? api.storage.local.get(defaults)
      : Promise.resolve(defaults);

    stored
      .then(function (loadedSettings) {
        settings.enabled = loadedSettings.enabled !== false;
        state.enabled = settings.enabled;
        vocabulary = readVocabulary(loadedSettings[STORAGE_KEY]);
        appearance = helpers.readAppearance(loadedSettings[helpers.UNDERLINE_KEY]);
        watchDocument();
        watchSettings();
        scheduleRoot(document.body);
      })
      .catch(function (error) {
        setError("could not read settings", error);
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
})();
