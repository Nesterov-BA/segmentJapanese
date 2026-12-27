(function (global) {
  "use strict";

  var KANJI_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3005\u3006]/;
  var JAPANESE_RE =
    /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3005\u3006]/;
  var KANA_CHAR_RE =
    /[\u3041-\u3096\u309d-\u309f\u30a1-\u30fa\u30fc\u30fd-\u30ff]/;

  const UNDERLINE_KEY = "underlineAppearance";
  const DEFAULT_COLORS = Object.freeze({
    unknown: "#808080",
    new: "#C82222",
    learning: "#CC8500",
    known: "#00cc22",
  });

  function readAppearance(value) {
    const colors = {};
    const visible = {};
    for (const category of Object.keys(DEFAULT_COLORS)) {
      visible[category] = value?.visible?.[category] !== false;
      const color = value?.colors?.[category];
      colors[category] = typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)
        ? color : DEFAULT_COLORS[category];
    }
    const thickness = value?.thickness;
    const spacing = value?.spacing;
    return {
      colors,
      visible,
      spacing: Number.isFinite(spacing) && spacing >= 0 && spacing <= 0.5 ? spacing : 0.15,
      colorText: value?.colorText === true,
      underline: value?.underline !== false,
      thickness: Number.isInteger(thickness) && thickness >= 1 && thickness <= 8 ? thickness : 3,
    };
  }

  function styleHighlight(element, category, appearance) {
    const visible = appearance.visible[category] === true;
    const color = appearance.colors[category];
    const underline = visible && appearance.underline;
    element.style.color = visible && appearance.colorText ? color : "";
    element.style.textDecorationLine = underline ? "underline" : "none";
    element.style.textDecorationColor = underline ? color : "";
    element.style.textDecorationThickness = underline ? appearance.thickness + "px" : "";
  }

  function styleWord(span, category, appearance) {
    styleHighlight(span, category, appearance);
    const visible = appearance.visible[category] === true;
    span.style.display = visible ? "inline-block" : "inline";
    span.style.marginInlineEnd = visible ? appearance.spacing + "em" : "";
    span.title = visible ? span.dataset.libreFuriganaKey + " · " + category : "";
  }

  function textHasKanji(text) {
    return KANJI_RE.test(text);
  }

  function textHasJapanese(text) {
    return JAPANESE_RE.test(text);
  }

  function katakanaToHiragana(text) {
    return String(text || "").replace(/[\u30a1-\u30f6]/g, function (char) {
      return String.fromCharCode(char.charCodeAt(0) - 0x60);
    });
  }

  function getTokenReading(token) {
    if (token.reading && token.reading !== "*") {
      return token.reading;
    }
    if (token.pronunciation && token.pronunciation !== "*") {
      return token.pronunciation;
    }
    return "";
  }

  function getTokenBase(token) {
    if (token.basic_form && token.basic_form !== "*") {
      return token.basic_form;
    }
    return "";
  }

  function tokenNeedsReading(token) {
    if (!token || !textHasJapanese(token.surface_form || "")) {
      return false;
    }
    if (token.pos === "記号") {
      return false;
    }
    return Boolean(getTokenReading(token));
  }

  function appendText(documentRef, fragment, text) {
    if (text) {
      fragment.appendChild(documentRef.createTextNode(text));
    }
  }
  function appendHighlight(documentRef, fragment, surface, key, interval, appearance) {
    var category = "unknown";
    if (interval === null) {
      category = "new";
    } else if (interval !== undefined) {
      category = interval > 30 ? "known" : "learning";
    }
    var span = documentRef.createElement("span");
    span.className = "libre-furigana-highlight";
    span.textContent = surface;
    span.dataset.libreFuriganaCategory = category;
    span.dataset.libreFuriganaKey = key;
    styleWord(span, category, appearance);
    span.setAttribute("data-libre-furigana-ignore", "true");
    fragment.appendChild(span);
  }

  function findTokenStart(text, token, cursor) {
    var surface = token.surface_form || "";
    var preferred =
      typeof token.word_position === "number"
        ? token.word_position - 1
        : cursor;

    if (
      preferred >= cursor &&
      text.slice(preferred, preferred + surface.length) === surface
    ) {
      return preferred;
    }

    var found = text.indexOf(surface, cursor);
    return found;
  }
  function getVocabularyKey(token) {
    return (getTokenBase(token) || token.surface_form || "").toLowerCase();
  }

  function getReadingKey(token) {
    const reading = getTokenReading(token);
    return reading && token.pos ? token.pos + ":" + katakanaToHiragana(reading) : "";
  }

  function isKanaWord(word) {
    return Boolean(word) && Array.from(word).every((char) => KANA_CHAR_RE.test(char));
  }

  function lookupInterval(token, key, vocabulary) {
    if (vocabulary.words.has(key)) {
      return vocabulary.words.get(key);
    }

    const alternative = vocabulary.readings.get(getReadingKey(token));
    if (alternative && (isKanaWord(key) || isKanaWord(alternative))) {
      return vocabulary.words.get(alternative);
    }
    return undefined;
  }

  function createAnnotatedFragment(documentRef, text, tokens, vocabulary, appearance) {
    var fragment = documentRef.createDocumentFragment();
    var cursor = 0;
    var changed = false;

    tokens.forEach(function (token) {
      var surface = token.surface_form || "";
      var start = findTokenStart(text, token, cursor);
      if (start < 0 || !surface) {
        return;
      }
      appendText(documentRef, fragment, text.slice(cursor, start));
      if (tokenNeedsReading(token)) {
        const key = getVocabularyKey(token);
        appendHighlight(documentRef, fragment, surface, key, lookupInterval(token, key, vocabulary), appearance);
        changed = true;
      } else {
        appendText(documentRef, fragment, surface);
      }
      cursor = start + surface.length;
    });

    appendText(documentRef, fragment, text.slice(cursor));
    return changed ? fragment : null;
  }

  global.LibreFurigana = {
    UNDERLINE_KEY,
    readAppearance,
    styleHighlight,
    styleWord,
    createAnnotatedFragment: createAnnotatedFragment,
    getVocabularyKey: getVocabularyKey,
    getReadingKey,
    getTokenReading: getTokenReading,
    getTokenBase: getTokenBase,
    katakanaToHiragana: katakanaToHiragana,
    textHasJapanese: textHasJapanese,
    textHasKanji: textHasKanji,
    tokenNeedsReading: tokenNeedsReading,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
