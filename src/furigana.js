(function (global) {
  "use strict";

  var KANJI_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3005\u3006]/;
  var JAPANESE_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3005\u3006]/;
  var KANA_CHAR_RE = /[\u3041-\u3096\u309d-\u309f\u30a1-\u30fa\u30fc\u30fd-\u30ff]/;

  function textHasKanji(text) {
    return KANJI_RE.test(text);
  }

  function textHasJapanese(text) {
    return JAPANESE_RE.test(text);
  }

  function isKanaChar(char) {
    return KANA_CHAR_RE.test(char);
  }

  function katakanaToHiragana(text) {
    return String(text || "").replace(/[\u30a1-\u30f6]/g, function (char) {
      return String.fromCharCode(char.charCodeAt(0) - 0x60);
    });
  }

  function hiraganaToKatakana(text) {
    return String(text || "").replace(/[\u3041-\u3096]/g, function (char) {
      return String.fromCharCode(char.charCodeAt(0) + 0x60);
    });
  }

  function normalizeReading(reading, outputScript) {
    var hiragana = katakanaToHiragana(reading);
    return outputScript === "katakana" ? hiraganaToKatakana(hiragana) : hiragana;
  }

  function groupSurface(surface) {
    var groups = [];
    Array.from(surface).forEach(function (char) {
      var type = isKanaChar(char) ? "kana" : "ruby";
      var last = groups[groups.length - 1];
      if (last && last.type === type) {
        last.text += char;
      } else {
        groups.push({ type: type, text: char });
      }
    });
    return groups;
  }

  function alignReading(surface, readingHiragana) {
    var groups = groupSurface(surface);
    var readingIndex = 0;
    var result = [];

    for (var index = 0; index < groups.length; index += 1) {
      var group = groups[index];

      if (group.type === "kana") {
        var kana = katakanaToHiragana(group.text);
        if (readingHiragana.slice(readingIndex, readingIndex + kana.length) !== kana) {
          return null;
        }
        result.push({ type: "text", text: group.text });
        readingIndex += kana.length;
        continue;
      }

      var nextKana = null;
      for (var nextIndex = index + 1; nextIndex < groups.length; nextIndex += 1) {
        if (groups[nextIndex].type === "kana") {
          nextKana = katakanaToHiragana(groups[nextIndex].text);
          break;
        }
      }

      var nextReadingIndex = readingHiragana.length;
      if (nextKana) {
        nextReadingIndex = readingHiragana.indexOf(nextKana, readingIndex);
        if (nextReadingIndex < readingIndex) {
          return null;
        }
      }

      var rubyReading = readingHiragana.slice(readingIndex, nextReadingIndex);
      if (!rubyReading) {
        return null;
      }

      result.push({ type: "ruby", text: group.text, reading: rubyReading });
      readingIndex = nextReadingIndex;
    }

    return readingIndex === readingHiragana.length ? result : null;
  }

  function createRubyPlan(surface, rawReading, options) {
    var outputScript = options && options.readingScript === "katakana" ? "katakana" : "hiragana";
    var readingHiragana = katakanaToHiragana(rawReading);

    if (!surface || !textHasKanji(surface) || !readingHiragana || readingHiragana === "*") {
      return [{ type: "text", text: surface || "" }];
    }

    var hasKana = Array.from(surface).some(isKanaChar);
    var aligned = hasKana ? alignReading(surface, readingHiragana) : null;
    var plan = aligned || [{ type: "ruby", text: surface, reading: readingHiragana }];

    return plan.map(function (part) {
      if (part.type !== "ruby") {
        return part;
      }
      return {
        type: "ruby",
        text: part.text,
        reading: normalizeReading(part.reading, outputScript)
      };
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

  function tokenNeedsReading(token) {
    if (!token || !textHasKanji(token.surface_form || "")) {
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

  function appendRuby(documentRef, fragment, surface, reading) {
    var ruby = documentRef.createElement("ruby");
    var rb = documentRef.createElement("rb");
    var rt = documentRef.createElement("rt");

    ruby.className = "libre-furigana";
    ruby.setAttribute("data-libre-furigana-surface", surface);
    rb.textContent = surface;
    rt.className = "libre-furigana-reading";
    rt.textContent = reading;

    ruby.appendChild(rb);
    ruby.appendChild(rt);
    fragment.appendChild(ruby);
  }

  function appendPlan(documentRef, fragment, plan) {
    var changed = false;
    plan.forEach(function (part) {
      if (part.type === "ruby") {
        appendRuby(documentRef, fragment, part.text, part.reading);
        changed = true;
      } else {
        appendText(documentRef, fragment, part.text);
      }
    });
    return changed;
  }

  function findTokenStart(text, token, cursor) {
    var surface = token.surface_form || "";
    var preferred = typeof token.word_position === "number" ? token.word_position - 1 : cursor;

    if (preferred >= cursor && text.slice(preferred, preferred + surface.length) === surface) {
      return preferred;
    }

    var found = text.indexOf(surface, cursor);
    return found >= cursor ? found : cursor;
  }

  function createAnnotatedFragment(documentRef, text, tokens, options) {
    var fragment = documentRef.createDocumentFragment();
    var cursor = 0;
    var changed = false;

    tokens.forEach(function (token) {
      var surface = token.surface_form || "";
      var start = findTokenStart(text, token, cursor);

      appendText(documentRef, fragment, text.slice(cursor, start));

      if (tokenNeedsReading(token)) {
        var originalSurface = text.slice(start, start + surface.length) || surface;
        changed = appendPlan(
          documentRef,
          fragment,
          createRubyPlan(originalSurface, getTokenReading(token), options)
        ) || changed;
      } else {
        appendText(documentRef, fragment, text.slice(start, start + surface.length));
      }

      cursor = start + surface.length;
    });

    appendText(documentRef, fragment, text.slice(cursor));
    return changed ? fragment : null;
  }

  global.LibreFurigana = {
    createAnnotatedFragment: createAnnotatedFragment,
    createRubyPlan: createRubyPlan,
    getTokenReading: getTokenReading,
    hiraganaToKatakana: hiraganaToKatakana,
    katakanaToHiragana: katakanaToHiragana,
    textHasJapanese: textHasJapanese,
    textHasKanji: textHasKanji,
    tokenNeedsReading: tokenNeedsReading
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
