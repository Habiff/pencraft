// Pencraft macOS helper commands. Runs under osascript (JavaScript for
// Automation) once per request and prints one JSON line.
// Arguments: argv[0] = JSON request { cmd, pid, ... }.
// Commands: ping, replace_span, copy_selection, paste.

function run(argv) {
  ObjC.import('Foundation');
  ObjC.import('AppKit');
  ObjC.import('ApplicationServices');

  var req = {};
  try { req = JSON.parse(argv[0] || '{}'); } catch (e) { req = {}; }
  var VERSION = '1.3.0';
  var out = { ok: false, code: 'failed', error: 'The macOS helper could not do that.' };

  function spin(seconds) {
    try {
      $.NSRunLoop.currentRunLoop.runModeBeforeDate($.NSDefaultRunLoopMode, $.NSDate.dateWithTimeIntervalSinceNow(seconds));
    } catch (e) {
      var until = Date.now() + seconds * 1000;
      while (Date.now() < until) { /* wait */ }
    }
  }

  try {
    var se = Application('System Events');
    var pb = $.NSPasteboard.generalPasteboard;

    function pasteboardText() {
      try {
        var value = ObjC.unwrap(pb.stringForType($.NSPasteboardTypeString));
        return typeof value === 'string' ? value : '';
      } catch (e) {
        return '';
      }
    }

    function setPasteboardText(text) {
      pb.clearContents;
      var item = $.NSPasteboardItem.alloc.init;
      item.setStringForType($(text), $.NSPasteboardTypeString);
      pb.writeObjects($.NSArray.arrayWithObject(item));
    }

    function frontProc() {
      return se.applicationProcesses.whose({ frontmost: true })[0];
    }

    function frontPid() {
      try { return Number(frontProc().unixId()); } catch (e) { return 0; }
    }

    function focusPid(pid) {
      if (!pid || frontPid() === pid) return true;
      try {
        var target = $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid);
        if (!target || target.isNil()) return false;
        target.activateWithOptions(2);
        for (var i = 0; i < 40 && frontPid() !== pid; i++) spin(0.03);
      } catch (e) { /* fall through to the check below */ }
      return frontPid() === pid;
    }

    function processFor(pid) {
      if (pid) {
        try {
          var list = se.applicationProcesses.whose({ unixId: pid });
          if (list && list.length > 0) return list[0];
        } catch (e) { /* use frontmost */ }
      }
      return frontProc();
    }

    var command = String(req.cmd || '');

    if (command === 'ping') {
      return JSON.stringify({ ok: true, command: 'ping', version: VERSION });
    }

    if (command === 'copy_selection') {
      var pidNow = frontPid();
      var selected = '';
      try {
        var focused = frontProc().attributes.byName('AXFocusedUIElement').value();
        var selectedAttr = focused.attributes.byName('AXSelectedText').value();
        if (typeof selectedAttr === 'string') selected = selectedAttr;
      } catch (e) { selected = ''; }
      if (selected.length > 0) {
        return JSON.stringify({ ok: true, hwnd: 'mac:' + pidNow, text: selected, clipboardBefore: null });
      }
      var beforeText = pasteboardText();
      var beforeCount = Number(pb.changeCount);
      se.keystroke('c', { using: 'command down' });
      var copied = '';
      for (var i = 0; i < 30; i++) {
        spin(0.06);
        if (Number(pb.changeCount) !== beforeCount) {
          copied = pasteboardText();
          if (copied.length > 0) break;
        }
      }
      if (!copied) {
        return JSON.stringify({
          ok: false,
          code: 'no_selection',
          error: 'No text was copied. Select text in your app first, then press the shortcut.',
          hwnd: 'mac:' + pidNow
        });
      }
      return JSON.stringify({ ok: true, hwnd: 'mac:' + pidNow, text: copied, clipboardBefore: beforeText });
    }

    if (command === 'paste') {
      var targetPid = Number(req.pid) || 0;
      if (!focusPid(targetPid)) {
        return JSON.stringify({ ok: false, code: 'focus_failed', error: 'Pencraft could not return focus to your app. Select the text again and retry.' });
      }
      spin(0.12);
      if (req.selectAll === true) {
        se.keystroke('a', { using: 'command down' });
        spin(0.08);
      }
      se.keystroke('v', { using: 'command down' });
      spin(0.45);
      return JSON.stringify({ ok: true, code: 'replaced' });
    }

    if (command === 'replace_span') {
      var pid = Number(req.pid) || 0;
      if (!focusPid(pid)) {
        return JSON.stringify({ ok: false, code: 'focus_failed', error: 'Pencraft could not return focus to your app. Click your text, then try the fix again.' });
      }
      spin(0.06);
      var proc = processFor(pid);
      var el = proc.attributes.byName('AXFocusedUIElement').value();
      if (!el) {
        return JSON.stringify({ ok: false, code: 'no_active_field', error: 'No active text field was found.' });
      }
      var subrole = '';
      try { subrole = String(el.subrole() || ''); } catch (eSub) { subrole = ''; }
      if (subrole === 'AXSecureTextField') {
        return JSON.stringify({ ok: false, code: 'field_changed', error: 'The active text field changed.' });
      }
      // Refuse to touch a different field than the one the watcher reported.
      // If the current element cannot be inspected, keep the span check below.
      var expectedKey = typeof req.fieldKey === 'string' ? req.fieldKey : '';
      if (pid && expectedKey) {
        try {
          var curRole = String(el.role() || '');
          var curPos = el.position();
          var curSize = el.size();
          if (curRole && curPos && curSize && curPos.length >= 2 && curSize.length >= 2) {
            var curKey = pid + '|' + curRole + '|' + Math.round(Number(curPos[0])) + ',' + Math.round(Number(curPos[1])) + ',' + Math.round(Number(curSize[0])) + ',' + Math.round(Number(curSize[1]));
            if (curKey !== expectedKey) {
              return JSON.stringify({ ok: false, code: 'field_changed', error: 'Click your text field and try the fix again.' });
            }
          }
        } catch (eKey) { /* key unavailable: fall back to the span and subrole checks */ }
      }
      var before = '';
      try { before = el.value(); } catch (e) { before = ''; }
      if (typeof before !== 'string') before = '';
      var start = Number(req.start);
      var end = Number(req.end);
      var expected = String(req.expectedText === undefined || req.expectedText === null ? '' : req.expectedText);
      var replacement = String(req.replacement === undefined || req.replacement === null ? '' : req.replacement);
      if (!(start >= 0 && end >= start && end <= before.length) || before.slice(start, end) !== expected) {
        return JSON.stringify({ ok: false, code: 'text_changed', error: 'The text changed. Pencraft will check it again.' });
      }
      var newText = before.slice(0, start) + replacement + before.slice(end);
      var applied = false;
      try { el.value = newText; applied = true; } catch (e) { applied = false; }
      if (!applied) {
        try { el.attributes.byName('AXValue').value = newText; applied = true; } catch (e2) { applied = false; }
      }
      if (!applied) {
        return JSON.stringify({ ok: false, code: 'replace_failed', error: 'This app does not let Pencraft change text in place.' });
      }
      spin(0.14);
      var after = null;
      try { after = el.value(); } catch (e3) { after = null; }
      // Some providers return null instead of the new value; an empty string is
      // a real answer and must fail verification when the replacement is not empty.
      if (after === null || after === undefined) after = newText;
      if (typeof after !== 'string') after = String(after);
      var normalize = function (value) { return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n'); };
      if (after !== newText && normalize(after) !== normalize(newText)) {
        return JSON.stringify({ ok: false, code: 'verify_failed', error: 'The text changed in an unexpected way. Pencraft will check it again.' });
      }
      // Caret position is left to the app; setting AXSelectedTextRange from JXA is not reliable.
      return JSON.stringify({ ok: true, via: 'value', text: after.length > 20000 ? after.slice(0, 20000) : after });
    }

    return JSON.stringify({ ok: false, code: 'bad_command', error: 'Unknown helper command: ' + command });
  } catch (e) {
    out = { ok: false, code: 'helper_error', error: String(e && e.message ? e.message : e) };
    return JSON.stringify(out);
  }
}
