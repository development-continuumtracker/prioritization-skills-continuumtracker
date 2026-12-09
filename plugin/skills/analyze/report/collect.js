// The first script of report.html. A page under a Content-Security-Policy can't run inline code,
// so the four collector functions live in this file. render.js (the last script) reads what they collected.
//
// The data files (report-data*.js, previous-data*.js) and report-schema.js call their collector with a JSON value.
// The agent's files (report-text.js, code-notes.js) are made by a fixed shell command from the agent's JSON files and
// call theirs with one base64 string of the UTF-8 JSON bytes, which is decoded here: the agent never writes code.
//
// The lock-down. The store lives in this closure, and render.js takes it once through continuumTakeCollected.
// The collectors and the taker are non-writable, and the built-ins render.js relies on are frozen before any other
// script runs, so a statement planted in a later file can't reach the store. It is defence in depth, not a sandbox:
// some globals render.js uses stay open (see the freeze below), and the page itself can still be edited.
'use strict';

(function () {
  var global = window;
  var store = { schema: [], reports: [], texts: [], codeNotes: [], failures: [] };
  var taken = false;

  // Strict base64: groups of four, padding only at the end, no spaces or line breaks.
  var BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

  // Kept before any other script runs, so a later file can't swap them.
  var atobNative = global.atob;
  var parseJson = JSON.parse;
  var decodeName = decodeURIComponent;
  var Bytes = Uint8Array;
  var decoder = typeof global.TextDecoder === 'function' ? new global.TextDecoder('utf-8', { fatal: true }) : null;
  var decodeUtf8 = decoder ? global.TextDecoder.prototype.decode : null;
  var currentScriptOf = getterOf(global.Document && global.Document.prototype, 'currentScript');
  var srcOf = getterOf(global.HTMLScriptElement && global.HTMLScriptElement.prototype, 'src');

  function getterOf(proto, name) {
    var descriptor = proto ? Object.getOwnPropertyDescriptor(proto, name) : null;
    return descriptor && typeof descriptor.get === 'function' ? descriptor.get : null;
  }

  // The file name of the script that is running: the last path segment of its URL, percent-decoded.
  // render.js uses it to tell current data (report-data*.js) from previous data (previous-data*.js).
  function scriptName() {
    var script = currentScriptOf ? currentScriptOf.call(document) : document.currentScript;
    var src = script ? String(srcOf ? srcOf.call(script) : script.src) : '';
    var path = src.split('#')[0].split('?')[0];
    var last = path.slice(path.lastIndexOf('/') + 1);
    try {
      return decodeName(last);
    } catch (error) {
      return last;
    }
  }

  // One base64 string of UTF-8 JSON bytes to its JSON value, or undefined when any step fails.
  function decodeBase64Json(value) {
    if (typeof value !== 'string' || !BASE64.test(value) || !decoder) return undefined;
    try {
      var binary = atobNative.call(global, value);
      var bytes = new Bytes(binary.length);
      for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return parseJson(decodeUtf8.call(decoder, bytes));
    } catch (error) {
      return undefined;
    }
  }

  function collectAgentFile(list, kind, value) {
    var file = scriptName();
    var data = decodeBase64Json(value);
    if (data === undefined) store.failures.push({ kind: kind, file: file });
    else list.push({ file: file, data: data });
  }

  function lock(name, value) {
    Object.defineProperty(global, name, { value: value, writable: false, configurable: false, enumerable: false });
  }

  lock('continuumSchema', function continuumSchema(schema) {
    store.schema.push(schema);
  });

  lock('continuumReport', function continuumReport(data) {
    store.reports.push({ file: scriptName(), data: data });
  });

  lock('continuumText', function continuumText(base64) {
    collectAgentFile(store.texts, 'text', base64);
  });

  lock('continuumCodeNotes', function continuumCodeNotes(base64) {
    collectAgentFile(store.codeNotes, 'notes', base64);
  });

  // render.js takes the store once; every later call gets null.
  lock('continuumTakeCollected', function continuumTakeCollected() {
    if (taken) return null;
    taken = true;
    return store;
  });

  // Freeze the common built-ins and pin their global names. This is defence in depth against careless or hostile
  // agent files: it does not cover every global (Set, Date, the DOM and others stay open) and cannot stop a script
  // from editing the page after render.js finishes. The real protection is that the agent never writes code: its
  // files are fixed base64 wrappers made by a shell command.
  var frozen = [Object.prototype, Array.prototype, String.prototype, RegExp.prototype, Function.prototype, JSON, Math, Object, Array, String];
  for (var f = 0; f < frozen.length; f += 1) Object.freeze(frozen[f]);
  var pinned = ['Object', 'Array', 'String', 'RegExp', 'Function', 'JSON', 'Math'];
  var define = Object.defineProperty;
  // The value is passed on: a global name can be an accessor (jsdom), which a bare writable: false would empty.
  for (var p = 0; p < pinned.length; p += 1) define(global, pinned[p], { value: global[pinned[p]], writable: false, configurable: false });
})();
