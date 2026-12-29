// Pencraft macOS live field watcher. Runs under osascript (JavaScript for
// Automation) and prints newline-delimited JSON events to stdout, using the
// same event names as the Windows UI Automation sidecar:
//   ready, permission, focus_changed, text_changed, blur
// Arguments: argv[0] = JSON config ({ ownPids, ignoredProcesses, maxTextChars }).
//
// It uses System Events (Accessibility) to read the focused editable element
// and its screen rectangle. Underlines are not drawn on macOS; the floating
// badge and the review panel are used instead.

function run(argv) {
  ObjC.import('Foundation');
  ObjC.import('AppKit');
  ObjC.import('ApplicationServices');

  var config = {};
  try { config = JSON.parse(argv[0] || '{}'); } catch (e) { config = {}; }
  var own = {};
  (config.ownPids || []).forEach(function (pid) { own[Number(pid)] = true; });
  var ignored = {};
  (config.ignoredProcesses || []).forEach(function (name) { ignored[String(name).toLowerCase()] = true; });
  var maxChars = Number(config.maxTextChars) || 20000;
  var VERSION = '1.3.0';
  var editableRoles = { AXTextArea: 1, AXTextField: 1, AXComboBox: 1, AXSearchField: 1 };
  // AXSecureTextField covers password boxes. Single-line fields labelled as a
  // card, OTP, passcode, PIN or similar credential are skipped as well. Whole
  // text areas are not matched by title, so a document named after a policy is
  // still checked.
  var sensitivePattern = /(?:^|[^a-z0-9])(?:password|passcode|pass[ _-]*code|pass[ _-]*phrase|one[ _-]*time(?:[ _-]*code)?|otp|totp|2fa|mfa|verification[ _-]*code|security[ _-]*code|cvv2?|cvc2?|csc|card[ _-]*number|credit[ _-]*card|debit[ _-]*card|card[ _-]*holder|cardholder|expir(?:y|ation)(?:[ _-]*date)?|iban|routing[ _-]*number|sort[ _-]*code|ssn|social[ _-]*security|pin)(?:$|[^a-z0-9])/i;
  var se = null;
  try { se = Application('System Events'); } catch (e) { se = null; }

  function spin(seconds) {
    try {
      $.NSRunLoop.currentRunLoop.runModeBeforeDate($.NSDefaultRunLoopMode, $.NSDate.dateWithTimeIntervalSinceNow(seconds));
    } catch (e) {
      var until = Date.now() + seconds * 1000;
      while (Date.now() < until) { /* wait */ }
    }
  }

  function emit(type, fields) {
    var out = { type: type };
    if (fields) {
      for (var key in fields) {
        if (Object.prototype.hasOwnProperty.call(fields, key)) out[key] = fields[key];
      }
    }
    try {
      var line = JSON.stringify(out) + '\n';
      var data = $(line).dataUsingEncoding($.NSUTF8StringEncoding);
      $.NSFileHandle.fileHandleWithStandardOutput.writeData(data);
    } catch (e) { /* the parent is gone */ }
  }

  function safe(fn, fallback) {
    try {
      var value = fn();
      return value === undefined ? fallback : value;
    } catch (e) {
      return fallback;
    }
  }

  function attr(el, name) {
    return safe(function () { return el.attributes.byName(name).value(); }, undefined);
  }

  function readFocused(proc) {
    var el = safe(function () { return proc.attributes.byName('AXFocusedUIElement').value(); }, null);
    if (!el) return null;
    var role = String(safe(function () { return el.role(); }, '') || '');
    var subrole = String(safe(function () { return el.subrole(); }, '') || '');
    var editableFlag = safe(function () { return attr(el, 'AXEditable'); }, undefined);
    var editable = editableRoles[role] === 1 || editableFlag === true || editableFlag === 1;
    if (!editable) return null;
    if (subrole === 'AXSecureTextField') return null;
    if (safe(function () { return el.enabled(); }, true) === false) return null;
    var readOnly = attr(el, 'AXReadOnly');
    if (readOnly === true || readOnly === 1) return null;
    if (role === 'AXTextField' || role === 'AXComboBox' || role === 'AXSearchField') {
      var labelParts = [
        attr(el, 'AXTitle'),
        attr(el, 'AXDescription'),
        attr(el, 'AXPlaceholderValue'),
        attr(el, 'AXIdentifier'),
        safe(function () { return el.name(); }, '')
      ];
      for (var li = 0; li < labelParts.length; li++) {
        var part = labelParts[li];
        if (typeof part === 'string' && sensitivePattern.test(part)) return null;
      }
    }

    var value = safe(function () { return el.value(); }, null);
    if (value === null || value === undefined) value = attr(el, 'AXValue');
    if (typeof value !== 'string') {
      value = safe(function () { return String(ObjC.unwrap(value)); }, '');
      if (typeof value !== 'string') value = '';
    }
    if (value.length > maxChars) value = value.slice(0, maxChars);

    var pos = safe(function () { return el.position(); }, null);
    var size = safe(function () { return el.size(); }, null);
    if (!pos || !size || pos.length < 2 || size.length < 2) return null;
    var x = Number(pos[0]);
    var y = Number(pos[1]);
    var w = Number(size[0]);
    var h = Number(size[1]);
    if (!isFinite(x) || !isFinite(y) || !isFinite(w) || !isFinite(h) || w <= 2 || h <= 2) return null;
    return {
      role: role,
      value: value,
      rect: { x: x, y: y, width: w, height: h }
    };
  }

  function reset() {
    return { key: '', text: '', hwnd: '', procName: '', pid: 0 };
  }

  emit('ready', { version: VERSION, maxTextChars: maxChars });

  function isAutomationDenied(e) {
    if (!e) return false;
    var num = Number(e.errorNumber);
    if (num === -1743 || num === -25211) return true;
    return String(e).indexOf('-1743') !== -1 || /not authori[sz]ed to send apple events/i.test(String(e));
  }

  var last = reset();
  var lastTrusted = null;
  var automationOk = true;

  for (;;) {
    var trusted = safe(function () { return !!$.AXIsProcessTrusted(); }, true);
    if (trusted !== lastTrusted) {
      lastTrusted = trusted;
      emit('permission', { trusted: trusted });
    }
    if (!trusted) {
      if (last.key) {
        emit('blur', { hwnd: last.hwnd, processName: last.procName, reason: 'permission' });
        last = reset();
      }
      spin(0.7);
      continue;
    }
    if (!se) {
      if (automationOk) {
        automationOk = false;
        emit('permission', { trusted: false, automation: false });
      }
      if (last.key) {
        emit('blur', { hwnd: last.hwnd, processName: last.procName, reason: 'automation' });
        last = reset();
      }
      spin(0.8);
      continue;
    }

    var proc = null;
    var pid = 0;
    var name = '';
    try {
      proc = se.applicationProcesses.whose({ frontmost: true })[0];
      pid = Number(proc.unixId());
      name = String(proc.name());
      if (!automationOk) {
        automationOk = true;
        emit('permission', { trusted: true, automation: true });
      }
    } catch (e) {
      proc = null;
      pid = 0;
      if (isAutomationDenied(e)) {
        if (automationOk) {
          automationOk = false;
          emit('permission', { trusted: false, automation: false });
        }
        if (last.key) {
          emit('blur', { hwnd: last.hwnd, processName: last.procName, reason: 'automation' });
          last = reset();
        }
        spin(0.8);
        continue;
      }
    }

    var skip = !proc || !pid || own[pid] === true || ignored[String(name).toLowerCase()] === true || /pencraft/i.test(name);
    var focus = null;
    if (!skip) {
      focus = safe(function () { return readFocused(proc); }, null);
    }

    if (!focus) {
      if (last.key) {
        emit('blur', { hwnd: last.hwnd, processName: last.procName, reason: 'blur' });
        last = reset();
      }
      spin(skip ? 0.55 : 0.3);
      continue;
    }

    var rect = focus.rect;
    var key = pid + '|' + focus.role + '|' + Math.round(rect.x) + ',' + Math.round(rect.y) + ',' + Math.round(rect.width) + ',' + Math.round(rect.height);
    var hwnd = 'mac:' + pid;

    if (key !== last.key) {
      var title = '';
      try {
        var wins = proc.windows;
        if (wins && wins.length > 0) title = String(wins[0].name());
      } catch (e) { title = ''; }
      last = { key: key, text: focus.value, hwnd: hwnd, procName: name, pid: pid };
      emit('focus_changed', {
        hwnd: hwnd,
        controlHwnd: key,
        processName: name,
        pid: pid,
        title: title,
        controlType: focus.role,
        controlRect: rect,
        clipRect: rect,
        text: focus.value,
        supportsTextPattern: false
      });
    } else if (focus.value !== last.text) {
      last.text = focus.value;
      emit('text_changed', {
        hwnd: hwnd,
        processName: name,
        text: focus.value,
        controlRect: rect,
        clipRect: rect,
        supportsTextPattern: false
      });
    }

    spin(0.28);
  }
}
