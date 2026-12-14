(function (global) {
  "use strict";

  var KANJI_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3005\u3006]/;
  var JAPANESE_RE =
    /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3005\u3006]/;
  var KANA_CHAR_RE =
    /[\u3041-\u3096\u309d-\u309f\u30a1-\u30fa\u30fc\u30fd-\u30ff]/;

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

  function createRubyPlan(surface, baseForm) {
    if (!surface || baseForm === "*") {
      return [{ type: "text", text: surface || "" }];
    }
    var plan = [{ type: "ruby", text: surface, reading: baseForm }];

    return plan.map(function (part) {
      if (part.type !== "ruby") {
        return part;
      }
      return {
        type: "ruby",
        text: part.text,
        reading: baseForm,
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
  function appendRuby(documentRef, fragment, surface, reading, words) {
    var span = documentRef.createElement("span");
    span.className = "libre-furigana-highlight";
    span.textContent = surface;
    span.style.display = "inline-block";
    span.style.textDecoration = "underline";
    if (tokenIsInWords(reading, words)) {
      span.style.textDecorationColor = "#00cc22";
    } else {
      span.style.textDecorationColor = "#C82222";
    }
    span.style.textDecorationThickness = "3px"; // <-- added: makes underline thicker
    span.style.marginInlineEnd = "0.15em";
    span.style.textUnderlineOffset = "auto";
    span.title = reading; // опционально

    // ВАЖНО: добавляем атрибут, чтобы этот элемент пропускался при повторной обработке
    span.setAttribute("data-libre-furigana-ignore", "true");

    fragment.appendChild(span);
  }
  function appendPlan(documentRef, fragment, plan, words) {
    var changed = false;
    plan.forEach(function (part) {
      if (part.type === "ruby") {
        appendRuby(documentRef, fragment, part.text, part.reading, words);
        changed = true;
      } else {
        appendText(documentRef, fragment, part.text);
      }
    });
    return changed;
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
    return found >= cursor ? found : cursor;
  }
  function tokenIsInWords(token, words) {
    const inDictionary = words.some((w) => w.toLowerCase() === token);
    return inDictionary;
  }

  function createAnnotatedFragment(documentRef, text, tokens, options, words) {
    var fragment = documentRef.createDocumentFragment();
    var cursor = 0;
    var changed = false;

    tokens.forEach(function (token) {
      var surface = token.surface_form || "";
      var start = findTokenStart(text, token, cursor);
      appendText(documentRef, fragment, text.slice(cursor, start));

      if (tokenNeedsReading(token)) {
        var originalSurface =
          text.slice(start, start + surface.length) || surface;
        changed =
          appendPlan(
            documentRef,
            fragment,
            createRubyPlan(originalSurface, getTokenBase(token), options),
            words,
          ) || changed;
      } else {
        appendText(
          documentRef,
          fragment,
          text.slice(start, start + surface.length),
        );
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
    getTokenBase: getTokenBase,
    katakanaToHiragana: katakanaToHiragana,
    textHasJapanese: textHasJapanese,
    textHasKanji: textHasKanji,
    tokenNeedsReading: tokenNeedsReading,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
