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
    for (const category of Object.keys(DEFAULT_COLORS)) {
      const color = value?.colors?.[category];
      colors[category] = typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)
        ? color : DEFAULT_COLORS[category];
    }
    const thickness = value?.thickness;
    return {
      colors,
      thickness: Number.isInteger(thickness) && thickness >= 1 && thickness <= 8 ? thickness : 3,
    };
  }

  function styleUnderline(element, category, appearance) {
    element.style.textDecorationColor = appearance.colors[category];
    element.style.textDecorationThickness = appearance.thickness + "px";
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
    span.style.display = "inline-block";
    span.style.textDecoration = "underline";
    span.dataset.libreFuriganaCategory = category;
    styleUnderline(span, category, appearance);
    span.style.marginInlineEnd = "0.15em";
    span.title = key + " · " + category;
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
    styleUnderline,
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
