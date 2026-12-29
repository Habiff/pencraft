// Pencraft UI Automation sidecar.
// A persistent, lightweight Windows process that watches the focused editable
// control with UI Automation and Win32 hooks and talks to the Electron main
// process with newline-delimited JSON on stdin/stdout. It never reads or writes
// the clipboard and never polls with PowerShell.
//
// Original code for Pencraft. Uses only the .NET runtime and Windows UI
// Automation APIs. No third-party packages.

using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Windows.Automation;
using System.Windows.Automation.Text;

namespace PencraftUia;

internal static class Program
{
    internal const string Version = "1.4.6";
    internal const int MaxTextChars = 20_000;

    private static readonly object Gate = new();
    private static readonly object OutLock = new();
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = false,
    };

    private static readonly HashSet<int> OwnPids = new();
    private static readonly HashSet<string> IgnoredProcesses = new(StringComparer.OrdinalIgnoreCase) { "pencraft.exe" };
    // Browser windows are owned by the Pencraft browser extension. The native
    // assistant never captures browser UI (including the Chrome omnibox) or web
    // text fields, so the extension keeps exclusive ownership of eligible web
    // fields and there is never a duplicate native overlay in a browser.
    private static readonly HashSet<string> BrowserProcesses = new(StringComparer.OrdinalIgnoreCase)
    {
        "chrome.exe", "msedge.exe", "brave.exe", "firefox.exe", "opera.exe",
        "vivaldi.exe", "arc.exe", "chromium.exe", "thorium.exe", "iexplore.exe",
    };

    private static ActiveControl? _active;
    private static readonly Dictionary<string, string> _fieldIds = new();
    // While Pencraft's own assist card has focus, keep tracking the field the
    // user was typing in so a draft can be inserted back into it.
    private static volatile bool _hold;
    private static long _emptyFgSince;
    private static string? _lastForeground = "";
    private static long _lastNullCheckTick;
    private static long _lastRectCheckTick;
    private static long _lastTextCheckTick;
    private static int _readScheduled;
    private static int _focusScheduled;
    private static int _pollBusy;
    private static int _focusRefreshBusy;
    private static int _rectBusy;
    private static readonly object FocusWorkerSync = new();
    private static readonly object FocusCommandGate = new();
    private static FocusWorkerState? _focusWorker;

    private static System.Threading.Timer? _readTimer;
    private static System.Threading.Timer? _pollTimer;
    private static System.Threading.Timer? _rectEmitTimer;

    private static WinEventDelegate? _winEventDelegate;
    private static IntPtr _foregroundHook;
    private static IntPtr _locationHook;
    private static IntPtr _moveSizeHook;
    private static IntPtr _destroyHook;
    private static IntPtr _minimizeHook;
    private static uint _hookThreadId;

    internal static void Emit(string type, Dictionary<string, object?>? fields = null)
    {
        var payload = new Dictionary<string, object?> { ["type"] = type };
        if (fields != null)
        {
            foreach (var pair in fields) payload[pair.Key] = pair.Value;
        }
        WriteLine(JsonSerializer.Serialize(payload, JsonOptions));
    }

    internal static void WriteLine(string line)
    {
        lock (OutLock)
        {
            try
            {
                Console.Out.WriteLine(line);
                Console.Out.Flush();
            }
            catch
            {
                // stdout closed: the parent is gone.
            }
        }
    }

    private static int Main()
    {
        try
        {
            Console.OutputEncoding = new UTF8Encoding(false);
            Console.InputEncoding = new UTF8Encoding(false);
        }
        catch
        {
            // Keep the defaults if the handle is redirected in an unusual way.
        }
        try
        {
            SetProcessDpiAwarenessContext(new IntPtr(-4)); // PER_MONITOR_AWARE_V2
        }
        catch
        {
            // Older Windows builds fall back to the default awareness.
        }

        _readTimer = new System.Threading.Timer(_ => ScheduledRead(), null, Timeout.Infinite, Timeout.Infinite);
        _pollTimer = new System.Threading.Timer(_ => Poll(), null, 150, 150);
        _rectEmitTimer = new System.Threading.Timer(_ => EmitRectChanged(), null, Timeout.Infinite, Timeout.Infinite);

        var hookThread = new Thread(HookThreadMain)
        {
            IsBackground = true,
            Name = "pencraft-uia-hooks",
        };
        hookThread.SetApartmentState(ApartmentState.MTA);
        hookThread.Start();

        StartUiaEvents();

        Emit("ready", new Dictionary<string, object?> { ["version"] = Version, ["maxTextChars"] = MaxTextChars });

        // Read commands from the parent until stdin closes.
        try
        {
            string? line;
            while ((line = Console.In.ReadLine()) != null)
            {
                if (string.IsNullOrWhiteSpace(line)) continue;
                // Capture this line per work item. A lambda that reads the shared
                // loop variable can handle a later line twice and skip this one.
                var queuedLine = line;
                var receivedAt = Environment.TickCount64;
                if (IsFocusCommand(queuedLine))
                {
                    // A focus request must run even when UIA reads for a hung target
                    // have occupied the shared thread pool. Its own thread keeps the
                    // bounded focus deadline intact; the gate serializes focus calls.
                    var focusLine = queuedLine;
                    var focusAt = receivedAt;
                    var focusCmd = new Thread(() =>
                    {
                        lock (FocusCommandGate) HandleLine(focusLine, focusAt);
                    })
                    {
                        IsBackground = true,
                        Name = "pencraft-focus-cmd",
                    };
                    focusCmd.Start();
                }
                else
                {
                    var queuedAt = receivedAt;
                    ThreadPool.QueueUserWorkItem(_ => HandleLine(queuedLine, queuedAt));
                }
            }
        }
        catch
        {
            // ignore read errors; treat as shutdown
        }
        Shutdown();
        return 0;
    }

    private static void Shutdown()
    {
        try { _readTimer?.Dispose(); } catch { }
        try { _pollTimer?.Dispose(); } catch { }
        try { _rectEmitTimer?.Dispose(); } catch { }
        try
        {
            Automation.RemoveAutomationFocusChangedEventHandler(OnFocusChanged);
            Automation.RemoveAutomationEventHandler(TextPattern.TextChangedEvent, AutomationElement.RootElement, OnTextChanged);
            Automation.RemoveAutomationEventHandler(TextPattern.TextSelectionChangedEvent, AutomationElement.RootElement, OnTextChanged);
        }
        catch { }
        try { if (_foregroundHook != IntPtr.Zero) UnhookWinEvent(_foregroundHook); } catch { }
        try { if (_locationHook != IntPtr.Zero) UnhookWinEvent(_locationHook); } catch { }
        try { if (_moveSizeHook != IntPtr.Zero) UnhookWinEvent(_moveSizeHook); } catch { }
        try { if (_destroyHook != IntPtr.Zero) UnhookWinEvent(_destroyHook); } catch { }
        try { if (_minimizeHook != IntPtr.Zero) UnhookWinEvent(_minimizeHook); } catch { }
    }

    // ------------------------------------------------------------------ UIA events

    private static void StartUiaEvents()
    {
        try
        {
            Automation.AddAutomationFocusChangedEventHandler(OnFocusChanged);
        }
        catch (Exception ex)
        {
            Log("focus handler: " + Describe(ex));
        }
        try
        {
            var root = AutomationElement.RootElement;
            Automation.AddAutomationEventHandler(TextPattern.TextChangedEvent, root, TreeScope.Subtree, OnTextChanged);
            Automation.AddAutomationEventHandler(TextPattern.TextSelectionChangedEvent, root, TreeScope.Subtree, OnTextChanged);
        }
        catch (Exception ex)
        {
            Log("text handlers: " + Describe(ex));
        }
    }

    private static void OnFocusChanged(object sender, AutomationFocusChangedEventArgs e)
    {
        ScheduleFocus();
    }

    private static void OnTextChanged(object sender, AutomationEventArgs e)
    {
        var act = _active;
        if (act == null) return;
        try
        {
            if (sender is AutomationElement element && element.Current.ProcessId != act.Pid) return;
        }
        catch
        {
            return;
        }
        ScheduleRead();
    }

    private static bool IsFocusCommand(string line)
    {
        try
        {
            using var doc = JsonDocument.Parse(line);
            return doc.RootElement.TryGetProperty("cmd", out var cmd) &&
                cmd.ValueKind == JsonValueKind.String && cmd.GetString() == "focus_field";
        }
        catch
        {
            return false;
        }
    }

    private static void ScheduleFocus()
    {
        if (Interlocked.CompareExchange(ref _focusScheduled, 1, 0) != 0) return;
        ThreadPool.QueueUserWorkItem(_ =>
        {
            try
            {
                // Do not stack refresh work behind a hung provider; one blocked
                // refresh is enough and the next event refreshes after it ends.
                if (Interlocked.CompareExchange(ref _focusRefreshBusy, 1, 0) != 0)
                {
                    Trace("focus refresh skipped busy");
                    return;
                }
                try { Thread.Sleep(40); RefreshFocus(); }
                finally { Interlocked.Exchange(ref _focusRefreshBusy, 0); }
            }
            finally { Interlocked.Exchange(ref _focusScheduled, 0); }
        });
    }

    private static void ScheduleRead()
    {
        try
        {
            _readTimer?.Change(70, Timeout.Infinite);
        }
        catch { }
    }

    // Poll and read work share one guard. If one callback is blocked inside a
    // hung target's provider, later ticks skip instead of occupying more pool
    // threads, so commands (including the dedicated focus thread) keep running.
    private static bool RunPollExclusive(Action work)
    {
        if (Interlocked.CompareExchange(ref _pollBusy, 1, 0) != 0) return false;
        try { work(); return true; }
        finally { Interlocked.Exchange(ref _pollBusy, 0); }
    }

    private static void ScheduledRead()
    {
        if (Interlocked.CompareExchange(ref _readScheduled, 1, 0) != 0) return;
        ThreadPool.QueueUserWorkItem(_ =>
        {
            try { RunPollExclusive(PollRead); }
            catch { }
            finally { Interlocked.Exchange(ref _readScheduled, 0); }
        });
    }

    private static void Poll()
    {
        RunPollExclusive(PollCore);
    }

    private static void PollCore()
    {
        try
        {
            var fg = GetForegroundWindow();
            var fgKey = fg.ToInt64().ToString();
            var act = _active;
            if (act == null || fgKey != act.TopHwndKey)
            {
                var tick = Environment.TickCount64;
                // Always look again soon while no field is tracked. Focus events can be
                // missed by some apps, and a window with no editable control at first
                // must still be picked up when the user clicks into a text box.
                var due = act != null || fgKey != _lastForeground || tick - Volatile.Read(ref _lastNullCheckTick) >= 450;
                if (due)
                {
                    Volatile.Write(ref _lastNullCheckTick, tick);
                    RefreshFocus();
                }
                return;
            }
            var now = Environment.TickCount64;
            if (now - Volatile.Read(ref _lastTextCheckTick) >= 150)
            {
                Volatile.Write(ref _lastTextCheckTick, now);
                PollRead();
            }
            else if (now - Volatile.Read(ref _lastRectCheckTick) >= 350)
            {
                Volatile.Write(ref _lastRectCheckTick, now);
                ReadRect(act, force: false);
            }
        }
        catch
        {
            // Polling must never kill the daemon.
        }
    }

    private static void PollRead()
    {
        lock (Gate)
        {
            var act = _active;
            if (act == null) return;
            var now = Environment.TickCount64;
            Volatile.Write(ref _lastTextCheckTick, now);
            if (now - _lastRectCheckTick >= 350)
            {
                Volatile.Write(ref _lastRectCheckTick, now);
                ReadRect(act, force: false);
            }
            try
            {
                var el = act.Element;
                if (el == null) return;
                if (el.Current.IsPassword || !el.Current.IsEnabled || IsSensitiveField(el))
                {
                    ClearActiveLocked("blur", "poll-disabled password=" + SafeBool(() => el.Current.IsPassword) + " enabled=" + SafeBool(() => el.Current.IsEnabled) + " sensitive=" + IsSensitiveField(el));
                    return;
                }
                var winFocus = FocusHwndOfWindow(GetForegroundWindow());
                if (act.ControlHwnd != IntPtr.Zero && winFocus != IntPtr.Zero && winFocus != act.ControlHwnd)
                {
                    Trace("poll win32-focus-moved fg=" + GetForegroundWindow().ToInt64() + " focus=" + winFocus.ToInt64() + " control=" + act.ControlHwnd.ToInt64());
                    RefreshFocusLocked(true);
                    return;
                }
                if (!el.Current.HasKeyboardFocus && !OwnOverlayHasFocus(act))
                {
                    Trace("poll lost-focus fg=" + GetForegroundWindow().ToInt64() + " top=" + act.TopHwndKey);
                    RefreshFocusLocked(true);
                    return;
                }
                var text = StripPlaceholder(el, ReadText(el, out var supportsTextPattern));
                if (text != act.Text)
                {
                    act.Text = text;
                    act.SupportsTextPattern = supportsTextPattern;
                    EmitTextChanged(act);
                }
            }
            catch (ElementNotAvailableException)
            {
                RefreshFocusLocked(true);
            }
            catch
            {
                // Transient provider errors are common while windows open or close.
            }
        }
    }

    // ------------------------------------------------------------------ WinEvent hooks

    private static void HookThreadMain()
    {
        _hookThreadId = GetCurrentThreadId();
        _winEventDelegate = WinEventProc;
        const uint WINEVENT_OUTOFCONTEXT = 0x0000;
        const uint WINEVENT_SKIPOWNPROCESS = 0x0002;
        var flags = WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS;
        _foregroundHook = SetWinEventHook(0x0003, 0x0003, IntPtr.Zero, _winEventDelegate, 0, 0, flags); // EVENT_SYSTEM_FOREGROUND
        _locationHook = SetWinEventHook(0x800B, 0x800B, IntPtr.Zero, _winEventDelegate, 0, 0, flags);   // EVENT_OBJECT_LOCATIONCHANGE
        _moveSizeHook = SetWinEventHook(0x000B, 0x000B, IntPtr.Zero, _winEventDelegate, 0, 0, flags);   // EVENT_SYSTEM_MOVESIZEEND
        _destroyHook = SetWinEventHook(0x8001, 0x8001, IntPtr.Zero, _winEventDelegate, 0, 0, flags);   // EVENT_OBJECT_DESTROY
        _minimizeHook = SetWinEventHook(0x0016, 0x0017, IntPtr.Zero, _winEventDelegate, 0, 0, flags);  // MINIMIZESTART / MINIMIZEEND
        while (GetMessage(out var msg, IntPtr.Zero, 0, 0) > 0)
        {
            TranslateMessage(ref msg);
            DispatchMessage(ref msg);
        }
    }

    private static void WinEventProc(IntPtr hWinEventHook, uint eventType, IntPtr hwnd, int idObject, int idChild, uint dwEventThread, uint dwmsEventTime)
    {
        try
        {
            switch (eventType)
            {
                case 0x0003: // foreground
                    ScheduleFocus();
                    break;
                case 0x800B: // location change (window move, scroll, resize)
                case 0x000B: // move/size end
                    ScheduleRectCheck();
                    break;
                case 0x8001: // destroy
                {
                    var act = _active;
                    if (act != null && hwnd != IntPtr.Zero && (hwnd == act.TopHwnd || hwnd == act.ControlHwnd))
                    {
                        ScheduleFocus();
                    }
                    break;
                }
                case 0x0016: // minimize start
                    if (_active?.TopHwnd == hwnd) ClearActive("window_hidden");
                    break;
                case 0x0017: // minimize end
                    ScheduleRectCheck();
                    break;
            }
        }
        catch
        {
            // Never let a hook exception cross the native callback boundary.
        }
    }

    private static void ScheduleRectCheck()
    {
        try { _rectEmitTimer?.Change(70, Timeout.Infinite); } catch { }
    }

    private static void EmitRectChanged()
    {
        if (Interlocked.CompareExchange(ref _rectBusy, 1, 0) != 0) return;
        try
        {
            lock (Gate)
            {
                var act = _active;
                if (act == null) return;
                if (!IsWindowVisible(act.TopHwnd))
                {
                    ClearActiveLocked("window_hidden");
                    return;
                }
                ReadRect(act, force: true);
            }
        }
        catch { }
        finally { Interlocked.Exchange(ref _rectBusy, 0); }
    }

    // ------------------------------------------------------------------ Focus + reading

    private static void RefreshFocus(bool force = true)
    {
        lock (Gate)
        {
            RefreshFocusLocked(force);
        }
    }

    private static void RefreshFocusLocked(bool force)
    {
        try
        {
            var fg = GetForegroundWindow();
            if (fg == IntPtr.Zero)
            {
                // An accessibility InvokePattern activation can briefly leave no
                // foreground window while it routes the click. Keep the held field
                // attached through that transition, but only for a short grace so a
                // real loss of foreground still detaches.
                if (_active != null)
                {
                    var tick = Environment.TickCount64;
                    if (_emptyFgSince == 0) _emptyFgSince = tick;
                    if (tick - _emptyFgSince < 1000) return;
                }
                _emptyFgSince = 0;
                ClearActiveLocked("blur", "fg-invalid fg=0");
                return;
            }
            _emptyFgSince = 0;
            if (!IsWindowVisible(fg))
            {
                ClearActiveLocked("blur", "fg-hidden fg=" + fg.ToInt64());
                return;
            }
            var fgKey = fg.ToInt64().ToString();
            // A poll may skip an unchanged window that still has no editable control,
            // but a real focus change (force) must always be inspected. The old guard
            // here stopped live checking in a window after the first non-text click.
            if (!force && _lastForeground == fgKey && _active == null)
            {
                return;
            }
            _lastForeground = fgKey;
            GetWindowThreadProcessId(fg, out var fgPid);
            var fgProc = ProcessName((int)fgPid);
            if (IsBrowserProcessName(fgProc))
            {
                _lastForeground = fgKey;
                if (_active != null || force)
                    Trace("browser-excluded fg=" + fgKey + " proc=" + fgProc + " active=" + (_active != null) + " hold=" + _hold);
                ClearActiveLocked("blur", "browser-excluded proc=" + fgProc);
                return;
            }
            if (_hold && _active != null && (OwnPids.Contains((int)fgPid) || IsIgnored(fgProc)))
            {
                return;
            }
            if (OwnPids.Contains((int)fgPid))
            {
                // Accessibility clients can activate a non-focusable overlay before
                // delivering its click. Keep only our own field overlays attached.
                if (_active != null && WindowTitle(fg) is "Pencraft status" or "Pencraft writer" or "Pencraft suggestion")
                    return;
                ClearActiveLocked("blur", "own-other title=[" + WindowTitle(fg) + "] class=[" + WindowClass(fg) + "] hold=" + _hold);
                return;
            }
            if (IsIgnored(fgProc) || IsIgnoredProcess((int)fgPid))
            {
                ClearActiveLocked("blur", "ignored-foreground proc=" + fgProc + " hold=" + _hold);
                return;
            }

            AutomationElement? focused = null;
            var winFocus = FocusHwndOfWindow(fg);
            if (winFocus != IntPtr.Zero)
            {
                try
                {
                    var byHwnd = AutomationElement.FromHandle(winFocus);
                    if (byHwnd != null && FindEditable(byHwnd) != null) focused = byHwnd;
                }
                catch { }
            }
            if (focused == null) { try { focused = AutomationElement.FocusedElement; } catch { } }
            if (focused == null)
            {
                ClearActiveLocked("blur", "no-focused fg=" + fgKey + " title=[" + WindowTitle(fg) + "] winFocus=" + winFocus.ToInt64());
                return;
            }
            int pid;
            try { pid = focused.Current.ProcessId; } catch { pid = (int)fgPid; }
            var focusProc = ProcessName(pid);
            if (IsBrowserProcessName(focusProc))
            {
                Trace("browser-excluded-focus pid=" + pid + " proc=" + focusProc + " fg=" + fgKey);
                ClearActiveLocked("blur", "browser-excluded-focus proc=" + focusProc);
                return;
            }
            if (OwnPids.Contains(pid) || IsIgnoredProcess(pid) || IsIgnored(ProcessName(pid)))
            {
                // Pencraft's own non-activating windows (the bubble, the fix card) can take
                // UI Automation focus when clicked while the app stays in the foreground.
                // Keep tracking the app's field then, or a click on the bubble would end
                // the session before the card opens.
                if (_active != null) return;
                ClearActiveLocked("blur", "own-followed-focus pid=" + pid + " fg=" + fgKey + " title=[" + WindowTitle(fg) + "]");
                return;
            }
            // The focused element should belong to the foreground window.
            if (fgPid != 0 && (uint)pid != fgPid && !IsChildOfForeground(fg, focused))
            {
                ClearActiveLocked("blur", "other-focus pid=" + pid + " fgPid=" + fgPid + " fg=" + fgKey + " title=[" + WindowTitle(fg) + "]");
                return;
            }

            var editable = FindEditable(focused);
            if (editable == null)
            {
                string ct = "?"; try { ct = focused.Current.ControlType?.ProgrammaticName ?? "?"; } catch { }
                ClearActiveLocked("blur", "no-editable pid=" + pid + " type=" + ct + " title=[" + WindowTitle(fg) + "]");
                return;
            }

            var el = editable;
            RectInfo? rectInfo;
            try
            {
                rectInfo = BuildRects(el, fg);
            }
            catch
            {
                rectInfo = null;
            }
            if (rectInfo == null)
            {
                ClearActiveLocked("blur", "no-rect pid=" + pid + " title=[" + WindowTitle(fg) + "]");
                return;
            }

            string text;
            bool supportsTextPattern;
            try
            {
                text = ReadText(el, out supportsTextPattern);
                text = StripPlaceholder(el, text);
            }
            catch (ElementNotAvailableException)
            {
                ClearActiveLocked("blur", "read-gone pid=" + pid + " title=[" + WindowTitle(fg) + "]");
                return;
            }

            var nativeHwnd = ElementNativeHandle(el);
            var ownHwnd = nativeHwnd != IntPtr.Zero;
            var ctrlHwnd = ownHwnd ? nativeHwnd : fg;
            var procName = ProcessName(pid);
            var title = WindowTitle(fg);
            var controlType = SafeControlType(el);
            var runtimeKey = RuntimeIdKey(el);
            // A real child HWND is a stable field identity. Controls without their own
            // HWND (WPF, WinUI, some Electron surfaces) use the UIA runtime identity so
            // two fields in one window are never merged into one field. A provider that
            // exposes no RuntimeId at all is only safe when this is the only same-type
            // no-HWND control in the window; with two or more, identity is ambiguous
            // and tracking fails closed instead of risking a fix in the wrong field.
            if (!ownHwnd && runtimeKey.Length == 0)
            {
                var candidates = CountNoHwndCandidates(fg, el);
                if (candidates != 1)
                {
                    Trace("no-hwnd ambiguous fg=" + fgKey + " type=" + controlType + " candidates=" + candidates + " textLen=" + text.Length);
                    ClearActiveLocked("blur", "ambiguous-no-runtime-id fg=" + fgKey + " type=" + controlType + " candidates=" + candidates);
                    return;
                }
            }
            var identityKey = ownHwnd
                ? "hwnd:" + ctrlHwnd.ToInt64()
                : "uia:" + fgKey + ":" + (runtimeKey.Length > 0 ? runtimeKey : "pid:" + pid + ":" + controlType);

            // Same field means the same top window, process and exact control. Do not
            // rely only on Automation.Compare: UIA proxies can be recreated while Win32
            // focus stays in the same control, and a false mismatch emitted a fresh
            // focus_changed that wiped the active suggestion and hid the card. A field
            // identified only by its control type (no HWND, no RuntimeId) must also be
            // the same UIA element, never merely the same fallback key.
            var stableIdentity = ownHwnd || runtimeKey.Length > 0;
            var same = _active != null && _active.TopHwnd == fg && _active.Pid == pid &&
                _active.ControlHwnd == ctrlHwnd &&
                ((stableIdentity && _active.IdentityKey == identityKey) ||
                    (!ownHwnd && !_active.OwnHwnd && SameElement(_active.Element, el)));
            if (!same)
            {
                var previous = _active;
                var fieldId = StableFieldId(identityKey);
                _active = new ActiveControl
                {
                    TopHwnd = fg,
                    FieldId = fieldId,
                    ControlHwnd = ctrlHwnd,
                    OwnHwnd = ownHwnd,
                    IdentityKey = identityKey,
                    TopHwndKey = fgKey,
                    Pid = pid,
                    ProcessName = procName,
                    Title = title,
                    Element = el,
                    RuntimeKey = runtimeKey,
                    Text = text,
                    SupportsTextPattern = supportsTextPattern,
                    SupportTextPattern2 = SupportsTextPattern2(el),
                    ControlRect = rectInfo.Control,
                    ClipRect = rectInfo.Clip,
                    ControlType = controlType,
                    LastRectCheckTick = Environment.TickCount64,
                };
                _ = previous;
                string dbgName = ""; string dbgClass = "";
                try { dbgName = el.Current.Name ?? ""; dbgClass = el.Current.ClassName ?? ""; } catch { }
                Trace("set-active hwnd=" + fgKey + " field=" + _active.FieldId + " control=" + ctrlHwnd.ToInt64() + " own=" + ownHwnd + " proc=" + procName + " textLen=" + text.Length + " type=" + controlType + " name=[" + dbgName + "] class=[" + dbgClass + "]");
                Emit("focus_changed", new Dictionary<string, object?>
                {
                    ["hwnd"] = fgKey,
                    ["fieldId"] = _active.FieldId,
                    ["controlHwnd"] = ctrlHwnd.ToInt64().ToString(),
                    ["processName"] = procName,
                    ["pid"] = pid,
                    ["title"] = title,
                    ["controlType"] = controlType,
                    ["controlRect"] = RectPayload(rectInfo.Control),
                    ["clipRect"] = RectPayload(rectInfo.Clip),
                    ["text"] = text,
                    ["supportsTextPattern"] = supportsTextPattern,
                    ["supportsTextPattern2"] = _active.SupportTextPattern2,
                });
                return;
            }

            var active = _active!;
            active.Element = el;
            active.RuntimeKey = runtimeKey;
            active.Title = title;
            active.ControlType = controlType;
            active.SupportsTextPattern = supportsTextPattern;
            if (text != active.Text)
            {
                active.Text = text;
                EmitTextChanged(active);
            }
            if (rectInfo.Control != active.ControlRect || rectInfo.Clip != active.ClipRect)
            {
                active.ControlRect = rectInfo.Control;
                active.ClipRect = rectInfo.Clip;
                EmitRectChanged(active);
            }
        }
        catch (ElementNotAvailableException)
        {
            ClearActiveLocked("blur", "element-gone");
        }
        catch (Exception ex)
        {
            Log("refresh: " + ex.Message);
        }
    }

    private static void ReadRect(ActiveControl act, bool force)
    {
        try
        {
            var fg = act.TopHwnd;
            if (!IsWindowVisible(fg))
            {
                ClearActiveLocked("window_hidden");
                return;
            }
            var rectInfo = BuildRects(act.Element!, fg);
            if (rectInfo == null) return;
            if (force || rectInfo.Control != act.ControlRect || rectInfo.Clip != act.ClipRect)
            {
                act.ControlRect = rectInfo.Control;
                act.ClipRect = rectInfo.Clip;
                EmitRectChanged(act);
            }
        }
        catch
        {
            // ignored
        }
    }

    private static void EmitTextChanged(ActiveControl act)
    {
        Emit("text_changed", new Dictionary<string, object?>
        {
            ["hwnd"] = act.TopHwndKey,
            ["fieldId"] = act.FieldId,
            ["controlHwnd"] = act.ControlHwnd.ToInt64().ToString(),
            ["processName"] = act.ProcessName,
            ["text"] = act.Text,
            ["controlRect"] = RectPayload(act.ControlRect),
            ["clipRect"] = RectPayload(act.ClipRect),
            ["supportsTextPattern"] = act.SupportsTextPattern,
        });
    }

    private static void EmitRectChanged(ActiveControl act)
    {
        Emit("rect_changed", new Dictionary<string, object?>
        {
            ["hwnd"] = act.TopHwndKey,
            ["controlRect"] = RectPayload(act.ControlRect),
            ["clipRect"] = RectPayload(act.ClipRect),
        });
    }

    private static void ClearActive(string reason)
    {
        lock (Gate) ClearActiveLocked(reason);
    }

    private static bool SafeBool(Func<bool> read)
    {
        try { return read(); } catch { return false; }
    }

    private static string WindowClass(IntPtr hwnd)
    {
        try
        {
            var sb = new StringBuilder(128);
            return GetClassName(hwnd, sb, sb.Capacity) > 0 ? sb.ToString() : "";
        }
        catch { return ""; }
    }

    private static void ClearActiveLocked(string reason, string? detail = null)
    {
        var act = _active;
        if (act == null) return;
        Trace("clear-active reason=" + reason + (detail != null ? " detail=" + detail : "") + " top=" + act.TopHwndKey + " field=" + act.FieldId + " hold=" + _hold);
        _active = null;
        Emit(reason == "window_hidden" ? "window_hidden" : "blur", new Dictionary<string, object?>
        {
            ["hwnd"] = act.TopHwndKey,
            ["processName"] = act.ProcessName,
            ["reason"] = reason,
        });
    }

    private static bool IsChildOfForeground(IntPtr fg, AutomationElement focused)
    {
        try
        {
            var fgRoot = GetAncestor(fg, 2 /* GA_ROOT */);
            if (fgRoot == IntPtr.Zero) return false;
            // Electron and browser edit providers can live in a separate renderer.
            var node = focused;
            for (var depth = 0; node != null && depth < 32; depth++)
            {
                var hwnd = new IntPtr(node.Current.NativeWindowHandle);
                if (hwnd != IntPtr.Zero && GetAncestor(hwnd, 2) == fgRoot) return true;
                node = TreeWalker.RawViewWalker.GetParent(node);
            }
            return false;
        }
        catch
        {
            return false;
        }
    }

    // Windows UIA only marks true password boxes with IsPassword. Card, OTP and
    // passcode boxes are matched by their accessible wording instead. Only Edit
    // and ComboBox controls are inspected: a Document's Name is the document or
    // window title, so a document called "Password policy" must stay checked.
    private static readonly Regex SensitiveFieldPattern = new(
        @"(?:^|[^a-z0-9])(?:passwords?|pass[ _-]*codes?|pass[ _-]*phrases?|one[ _-]*time(?:[ _-]*codes?)?|otp|totp|2fa|mfa|verification[ _-]*codes?|security[ _-]*codes?|cvv2?|cvc2?|csc|card[ _-]*numbers?|credit[ _-]*cards?|debit[ _-]*cards?|card[ _-]*holders?|cardholders?|expir(?:y|ation)(?:[ _-]*date)?|iban|routing[ _-]*numbers?|sort[ _-]*codes?|ssns?|social[ _-]*security(?:[ _-]*numbers?)?|pins?)(?:$|[^a-z0-9])",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static bool IsSensitiveField(AutomationElement element)
    {
        try
        {
            var type = element.Current.ControlType;
            if (type != ControlType.Edit && type != ControlType.ComboBox) return false;
            if (element.Current.IsPassword) return true;
            var parts = new List<string?>
            {
                element.Current.Name,
                element.Current.HelpText,
                element.Current.AutomationId,
                element.Current.ClassName,
            };
            try
            {
                var labeledBy = element.Current.LabeledBy;
                if (labeledBy != null) parts.Add(labeledBy.Current.Name);
            }
            catch { }
            foreach (var part in parts)
            {
                if (!string.IsNullOrWhiteSpace(part) && SensitiveFieldPattern.IsMatch(part)) return true;
            }
        }
        catch { }
        return false;
    }

    private static bool IsEditable(AutomationElement element)
    {
        try
        {
            if (!element.Current.IsEnabled) return false;
            if (element.Current.IsPassword) return false;
            if (IsSensitiveField(element)) return false;
            // WPF and WinUI editors expose a selection overlay as its own Edit
            // element. It is never the text field; never attach to it.
            try
            {
                var cls = element.Current.ClassName ?? "";
                if (cls.IndexOf("SelectionLayer", StringComparison.OrdinalIgnoreCase) >= 0) return false;
            }
            catch { }
            var controlType = element.Current.ControlType;
            // Real caret only: a merely focusable container (chat page, message
            // history, background indicators) must never be checked.
            if (!element.Current.HasKeyboardFocus) return false;

            bool hasValue = false;
            bool valueReadOnly = false;
            if (element.TryGetCurrentPattern(ValuePattern.Pattern, out var vpObj) && vpObj is ValuePattern vp)
            {
                hasValue = true;
                try { valueReadOnly = vp.Current.IsReadOnly; } catch { valueReadOnly = true; }
            }
            bool hasText = false;
            TextPattern? tp = null;
            if (element.TryGetCurrentPattern(TextPattern.Pattern, out var tpObj) && tpObj is TextPattern pattern)
            {
                hasText = true;
                tp = pattern;
            }

            if (controlType == ControlType.Edit || controlType == ControlType.ComboBox)
            {
                if (hasValue && valueReadOnly) return false;
                return hasValue || hasText;
            }
            if (controlType == ControlType.Document)
            {
                // Word, Notepad, rich text boxes and contenteditables expose documents.
                // Read-only viewers and web pages also expose Document, so require a
                // writable document (or a writable value) and keyboard focus support.
                if (hasValue && !valueReadOnly) return true;
                if (!hasText || tp == null) return false;
                try
                {
                    var ro = tp.DocumentRange.GetAttributeValue(TextPattern.IsReadOnlyAttribute);
                    if (ro is bool isReadOnly) return !isReadOnly && HasCaret(tp);
                    // A mixed answer means a page or viewer with only some editable parts:
                    // chat history + composer, web page + form. The whole document is
                    // never the field, in browsers and Electron apps alike; only the
                    // focused editable child is.
                    return false;
                }
                catch
                {
                    // Some providers do not implement the attribute; allow known editors.
                    var proc = ProcessName(element.Current.ProcessId);
                    return proc is "winword.exe" or "soffice.bin" or "notepad.exe" or "wordpad.exe" or "onenote.exe";
                }
            }
            // Chromium/Electron contenteditable controls can appear as Custom, Group or Pane.
            if ((controlType == ControlType.Custom || controlType == ControlType.Group || controlType == ControlType.Pane) && hasText)
            {
                try
                {
                    var ro = tp!.DocumentRange.GetAttributeValue(TextPattern.IsReadOnlyAttribute);
                    if (ro is bool isReadOnly) return !isReadOnly && HasCaret(tp!);
                }
                catch { }
                return false;
            }
            return false;
        }
        catch
        {
            return false;
        }
    }

    private static bool HasCaret(TextPattern tp)
    {
        try
        {
            var selection = tp.GetSelection();
            return selection != null && selection.Length > 0;
        }
        catch
        {
            return false;
        }
    }

    private static bool IsBrowserProcessName(string proc)
    {
        return !string.IsNullOrEmpty(proc) && BrowserProcesses.Contains(proc);
    }

    private static bool IsBrowserProcess(AutomationElement element)
    {
        try
        {
            return IsBrowserProcessName(ProcessName(element.Current.ProcessId));
        }
        catch
        {
            return false;
        }
    }

    private static AutomationElement? FindEditable(AutomationElement focused)
    {
        // Browser UI and web fields belong to the browser extension. Native UIA
        // must never promote them to a tracked field.
        if (IsBrowserProcess(focused)) return null;
        // Never promote a protected or read-only edit to its containing document.
        if (focused.Current.IsPassword || !focused.Current.IsEnabled || IsSensitiveField(focused)) return null;
        if (IsEditable(focused)) return focused;
        if (focused.Current.ControlType == ControlType.Edit) return null;
        try
        {
            var walker = TreeWalker.ControlViewWalker;
            var current = focused;
            for (var i = 0; i < 6; i++)
            {
                var parent = walker.GetParent(current);
                if (parent == null) break;
                if (parent.Current.IsPassword || IsSensitiveField(parent)) return null;
                if (!parent.Current.HasKeyboardFocus) return null;
                if (IsEditable(parent)) return parent;
                current = parent;
            }
        }
        catch { }
        return null;
    }

    // Ghost/placeholder text is rendered inside empty fields and chat inputs;
    // providers surface it as the element Name or HelpText. It is not user
    // text and must never be checked or underlined.
    private static string StripPlaceholder(AutomationElement element, string text)
    {
        try
        {
            var trimmed = text.Trim();
            if (trimmed.Length == 0) return text;
            var name = element.Current.Name?.Trim();
            var help = element.Current.HelpText?.Trim();
            if (string.Equals(trimmed, name, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(trimmed, help, StringComparison.OrdinalIgnoreCase))
                return "";
        }
        catch { }
        return text;
    }

    private static string ReadText(AutomationElement element, out bool supportsTextPattern)
    {
        supportsTextPattern = false;
        if (element.Current.IsPassword || IsSensitiveField(element))
        {
            Trace("readtext-sensitive pwd=" + SafeBool(() => element.Current.IsPassword) + " sensitive=" + IsSensitiveField(element));
            return "";
        }
        string? tpText = null;
        string tpErr = "";
        try
        {
            if (element.TryGetCurrentPattern(TextPattern.Pattern, out var tpObj) && tpObj is TextPattern tp)
            {
                supportsTextPattern = true;
                try { tpText = tp.DocumentRange.GetText(MaxTextChars); } catch (Exception ex) { tpErr = ex.Message; }
                if (tpText != null && tpText.Length > 0) return CanonicalTextPattern(tpText);
            }
        }
        catch (Exception ex) { tpErr = ex.Message; }
        string valueText = "";
        string vpErr = "";
        try
        {
            if (element.TryGetCurrentPattern(ValuePattern.Pattern, out var vpObj) && vpObj is ValuePattern vp)
            {
                valueText = vp.Current.Value ?? "";
                if (valueText.Length > 0) return valueText;
            }
        }
        catch (Exception ex) { vpErr = ex.Message; }
        string nm = ""; string cl = "";
        try { nm = element.Current.Name ?? ""; cl = element.Current.ClassName ?? ""; } catch { }
        // Only this element's own patterns may supply text. Never substitute
        // another focused element: that could read a different field.
        Trace("readtext-empty tpSet=" + (tpText != null) + " tpErr=[" + tpErr + "] vpErr=[" + vpErr + "] name=[" + nm + "] class=[" + cl + "]");
        return "";
    }

    // RichEdit's TextPattern includes the final paragraph mark as a trailing '\r'
    // before an edit but can omit it after EM_REPLACESEL. Drop exactly one
    // terminal paragraph mark so reads, span offsets and exact verification all
    // use the same logical text; a real trailing newline is still preserved.
    private static string CanonicalTextPattern(string text)
    {
        return text.Length > 0 && text[text.Length - 1] == '\r' ? text.Substring(0, text.Length - 1) : text;
    }

    private static bool SupportsTextPattern2(AutomationElement element)
    {
        try
        {
            var pattern = AutomationPattern.LookupById(10024); // UIA_TextPattern2Id
            return pattern != null && element.TryGetCurrentPattern(pattern, out _);
        }
        catch
        {
            return false;
        }
    }

    private static string SafeControlType(AutomationElement element)
    {
        try
        {
            var ct = element.Current.ControlType;
            if (ct == ControlType.Edit) return "Edit";
            if (ct == ControlType.Document) return "Document";
            if (ct == ControlType.ComboBox) return "ComboBox";
            return ct?.ProgrammaticName?.Replace("ControlType.", "") ?? "Unknown";
        }
        catch
        {
            return "Unknown";
        }
    }

    private static IntPtr ElementNativeHandle(AutomationElement element)
    {
        try
        {
            var h = element.Current.NativeWindowHandle;
            return h != 0 ? new IntPtr(h) : IntPtr.Zero;
        }
        catch
        {
            return IntPtr.Zero;
        }
    }

    private static bool SameElement(AutomationElement? a, AutomationElement? b)
    {
        try { return a != null && b != null && Automation.Compare(a, b); }
        catch { return false; }
    }

    // Count same-type enabled controls without their own HWND in the window (capped
    // at 2). A provider that returns no RuntimeId is only trusted when exactly one
    // such control exists, so a pending fix can never land in a sibling field.
    private static int CountNoHwndCandidates(IntPtr fg, AutomationElement focused)
    {
        try
        {
            var root = AutomationElement.FromHandle(fg);
            if (root == null) return 0;
            var type = focused.Current.ControlType;
            if (type == null) return 0;
            var condition = new AndCondition(
                new PropertyCondition(AutomationElement.ControlTypeProperty, type),
                new PropertyCondition(AutomationElement.IsEnabledProperty, true));
            var found = root.FindAll(TreeScope.Descendants, condition);
            if (found == null) return 0;
            var count = 0;
            for (var i = 0; i < found.Count && count < 2; i++)
            {
                var candidate = found[i];
                if (candidate == null) continue;
                if (ElementNativeHandle(candidate) != IntPtr.Zero) continue;
                count++;
            }
            return count;
        }
        catch
        {
            return 0;
        }
    }

    private static string WindowTitle(IntPtr hwnd)
    {
        try
        {
            var sb = new StringBuilder(512);
            var len = GetWindowText(hwnd, sb, sb.Capacity);
            return len > 0 ? sb.ToString(0, len) : "";
        }
        catch
        {
            return "";
        }
    }

    private static string ProcessName(int pid)
    {
        try
        {
            using var process = Process.GetProcessById(pid);
            return process.ProcessName.ToLowerInvariant() + ".exe";
        }
        catch
        {
            return "";
        }
    }

    /// <summary>True when a Pencraft overlay holds UIA focus while the tracked app is still the foreground window.</summary>
    private static bool OwnOverlayHasFocus(ActiveControl act)
    {
        try
        {
            var fg = GetForegroundWindow();
            if (fg.ToInt64().ToString() != act.TopHwndKey) return false;
            var focused = AutomationElement.FocusedElement;
            if (focused == null) return false;
            var pid = focused.Current.ProcessId;
            return OwnPids.Contains(pid) || IsIgnored(ProcessName(pid));
        }
        catch
        {
            return false;
        }
    }

    /// <summary>True when Pencraft's own card, pill, panel or writer window is in front of the tracked field.</summary>
    private static bool OwnOverlayOwnsFocus(ActiveControl act)
    {
        try
        {
            if (act.Element == null || !IsWindowVisible(act.TopHwnd)) return false;
            var fg = GetForegroundWindow();
            if (fg == act.TopHwnd) return OwnOverlayHasFocus(act);
            GetWindowThreadProcessId(fg, out var fgPid);
            if (!OwnPids.Contains((int)fgPid) && !IsIgnored(ProcessName((int)fgPid))) return false;
            var title = WindowTitle(fg);
            return _hold || title is "Pencraft suggestion" or "Pencraft status" or "Pencraft writer";
        }
        catch
        {
            return false;
        }
    }

    // Bounded responsiveness probe: a hung window does not answer WM_NULL
    // within the timeout. Used before any call that can block on the target
    // thread (SetForegroundWindow, SetFocus).
    private static bool IsWindowResponsive(IntPtr hwnd, int timeoutMs)
    {
        try
        {
            if (hwnd == IntPtr.Zero || !IsWindow(hwnd)) return false;
            if (IsHungAppWindow(hwnd)) return false;
            var ok = SendMessageTimeout(hwnd, 0 /* WM_NULL */, IntPtr.Zero, IntPtr.Zero, SmtoAbortIfHung, (uint)Math.Max(1, timeoutMs), out _);
            return ok != IntPtr.Zero;
        }
        catch
        {
            return false;
        }
    }

    private static bool TrySetForeground(IntPtr hwnd) => TrySetForeground(hwnd, true);

    private static bool TrySetForeground(IntPtr hwnd, bool probeTarget)
    {
        try
        {
            if (GetForegroundWindow() == hwnd) return true;
            if (!IsWindowVisible(hwnd)) return false;
            // SetForegroundWindow sends activation messages synchronously and can
            // block for many seconds on a hung target thread. Probe first with a
            // bounded WM_NULL; a hung target is never activated or focused.
            if (probeTarget && !IsWindowResponsive(hwnd, 150))
            {
                Trace("set-foreground target-unresponsive hwnd=" + hwnd.ToInt64());
                return false;
            }
            if (IsIconic(hwnd)) ShowWindow(hwnd, 9);
            var fg = GetForegroundWindow();
            uint pid;
            var fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out pid) : 0;
            var curThread = GetCurrentThreadId();
            // Never attach to a hung foreground thread; the switch does not need it.
            var attached = false;
            if (fgThread != 0 && fgThread != curThread && !IsHungAppWindow(fg))
                attached = AttachThreadInput(curThread, fgThread, true);
            try
            {
                // A tap of Alt releases the Windows foreground lock for this switch.
                keybd_event(0x12, 0, 0, UIntPtr.Zero);
                keybd_event(0x12, 0, 2, UIntPtr.Zero);
                BringWindowToTop(hwnd);
                SetForegroundWindow(hwnd);
            }
            finally
            {
                if (attached) AttachThreadInput(curThread, fgThread, false);
            }
            for (var i = 0; i < 10; i++)
            {
                if (GetForegroundWindow() == hwnd) return true;
                Thread.Sleep(20);
            }
            return GetForegroundWindow() == hwnd;
        }
        catch
        {
            return false;
        }
    }

    private const int FocusRestoreBudgetMs = 4200;
    private const int FocusRestoreAttempts = 3;
    private const int FocusPollStepMs = 20;
    private const int FocusAutoReadyMs = 300;
    private const int FocusWin32ReadyMs = 800;
    private const int FocusUiaWaitMs = 1500;

    private static bool HasWin32FieldFocus(ActiveControl act)
    {
        try
        {
            // The fallback handle is the top window, not the field. Only a control
            // that owns its own HWND can be proven focused through Win32.
            if (!act.OwnHwnd || act.ControlHwnd == IntPtr.Zero) return false;
            if (GetForegroundWindow() != act.TopHwnd) return false;
            return FocusHwndOfWindow(act.TopHwnd) == act.ControlHwnd;
        }
        catch
        {
            return false;
        }
    }

    // Confirm the tracked top window, process and exact control HWND are still
    // alive before any focus or edit action. A switched/closed field must fail
    // closed instead of moving focus or writing into a different control.
    private static bool FieldTargetStillValid(ActiveControl act, bool requireCurrent)
    {
        try
        {
            if (act.TopHwnd == IntPtr.Zero || act.Element == null || !IsWindowVisible(act.TopHwnd)) return false;
            if (requireCurrent)
            {
                var current = _active;
                if (current == null || current.TopHwnd != act.TopHwnd || current.Pid != act.Pid ||
                    current.FieldId != act.FieldId || current.ControlHwnd != act.ControlHwnd) return false;
            }
            if (GetWindowThreadProcessId(act.TopHwnd, out var topPid) == 0 || (int)topPid != act.Pid) return false;
            if (act.ControlHwnd != IntPtr.Zero)
            {
                if (!IsWindow(act.ControlHwnd)) return false;
                if (GetAncestor(act.ControlHwnd, 2 /* GA_ROOT */) != act.TopHwnd) return false;
                if (GetWindowThreadProcessId(act.ControlHwnd, out var controlPid) == 0 || (int)controlPid != act.Pid) return false;
            }
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static bool WaitForFieldFocus(ActiveControl act, long untilTick, bool requireCurrent)
    {
        while (true)
        {
            if (FieldTargetStillValid(act, requireCurrent))
            {
                if (HasWin32FieldFocus(act)) return true;
                if (!act.OwnHwnd && HasCurrentFieldFocus(act)) return true;
            }
            if (Environment.TickCount64 >= untilTick) return false;
            Thread.Sleep(FocusPollStepMs);
        }
    }

    // One focus-changing call at a time. A worker that exceeds the shared
    // deadline is cancelled: if it has not started the call it stops, and if it
    // is already blocked inside the call, its late completion is never reported
    // as success. Done is not disposed because the abandoned worker still sets
    // it in its finally block.
    private sealed class FocusWorkerState
    {
        public string Kind = "";
        public volatile bool Cancelled;
        public bool Result;
        public readonly ManualResetEventSlim Done = new(false);
    }

    // Test-only hook. PENCRAFT_UIA_TEST_FOCUS_GATE names a trigger file. While it
    // exists, focus workers announce themselves in "<file>.entered" and block like
    // a hung native call until "<file>.release" exists. The native suite uses it to
    // hold a real worker past its deadline, prove the caller abandons it without
    // typing, then release it to prove the cancelled worker makes no late focus
    // call and frees the single-flight slot for recovery. Inactive unless the
    // environment variable is set.
    private static bool WaitTestFocusGate(FocusWorkerState state, string kind)
    {
        var gate = Environment.GetEnvironmentVariable("PENCRAFT_UIA_TEST_FOCUS_GATE");
        if (string.IsNullOrEmpty(gate) || !System.IO.File.Exists(gate)) return true;
        try
        {
            System.IO.File.WriteAllText(gate + ".entered", kind + "\n");
            Trace("focus gate entered kind=" + kind);
            var release = gate + ".release";
            var until = Environment.TickCount64 + 30000;
            while (Environment.TickCount64 < until && !System.IO.File.Exists(release)) Thread.Sleep(20);
            if (!System.IO.File.Exists(release)) { Trace("focus gate timed-out kind=" + kind); return false; }
            Trace("focus gate released kind=" + kind + " cancelled=" + state.Cancelled);
            return !state.Cancelled;
        }
        catch (Exception ex)
        {
            Trace("focus gate ex " + ex.Message);
            return false;
        }
    }

    private static bool TryRunFocusWorker(string kind, int waitMs, Func<FocusWorkerState, bool> work)
    {
        FocusWorkerState state;
        lock (FocusWorkerSync)
        {
            if (_focusWorker != null)
            {
                Trace("focus worker busy kind=" + kind + " running=" + _focusWorker.Kind);
                return false;
            }
            state = new FocusWorkerState { Kind = kind };
            _focusWorker = state;
        }
        var thread = new Thread(() =>
        {
            var ok = false;
            try
            {
                if (!WaitTestFocusGate(state, kind))
                {
                    Trace("focus worker cancelled-after-gate kind=" + kind);
                }
                else if (state.Cancelled) Trace("focus worker cancelled-before-start kind=" + kind);
                else ok = work(state);
            }
            catch (Exception ex) { Trace("focus worker ex kind=" + kind + " " + ex.Message); }
            finally
            {
                state.Result = ok;
                lock (FocusWorkerSync)
                {
                    if (ReferenceEquals(_focusWorker, state)) _focusWorker = null;
                }
                try { state.Done.Set(); } catch { }
            }
        })
        {
            IsBackground = true,
            Name = "pencraft-focus-" + kind,
        };
        thread.Start();
        if (waitMs < 0) waitMs = 0;
        var finished = state.Done.Wait(waitMs);
        if (!finished)
        {
            lock (FocusWorkerSync) state.Cancelled = true;
            Trace("focus worker abandoned kind=" + kind + " waitMs=" + waitMs);
            return false;
        }
        var result = state.Result;
        Trace("focus worker done kind=" + kind + " ok=" + result + " waitMs=" + waitMs);
        return result;
    }

    // Attach a bounded worker thread to the target UI thread and focus the exact
    // tracked control. Win32 focus is used only for a control with its own HWND,
    // after the foreground window, process, root window and handle were
    // re-validated inside the worker. A hung target UI thread blocks only this
    // worker, never the sidecar command thread or the replace gate.
    private static bool TrySetWin32Focus(ActiveControl act, bool requireCurrent, long deadline)
    {
        if (!act.OwnHwnd || act.ControlHwnd == IntPtr.Zero) return false;
        if (!FieldTargetStillValid(act, requireCurrent) || GetForegroundWindow() != act.TopHwnd)
        {
            Trace("restore win32-focus invalid-target");
            return false;
        }
        var controlThread = GetWindowThreadProcessId(act.ControlHwnd, out var controlPid);
        if (controlThread == 0 || (int)controlPid != act.Pid)
        {
            Trace("restore win32-focus bad-thread");
            return false;
        }
        var waitMs = (int)Math.Min(Math.Max(0, deadline - Environment.TickCount64), int.MaxValue);
        if (waitMs <= 0) return false;
        return TryRunFocusWorker("win32-focus", waitMs, state =>
        {
            if (state.Cancelled) { Trace("focus worker cancelled kind=win32-focus before-attach"); return false; }
            var currentThread = GetCurrentThreadId();
            var attached = controlThread == currentThread || AttachThreadInput(currentThread, controlThread, true);
            if (!attached)
            {
                Trace("restore win32-focus attach-failed");
                return false;
            }
            try
            {
                if (state.Cancelled) { Trace("focus worker cancelled kind=win32-focus after-attach"); return false; }
                if (!FieldTargetStillValid(act, requireCurrent) || GetForegroundWindow() != act.TopHwnd)
                {
                    Trace("restore win32-focus invalid-before-set");
                    return false;
                }
                SetWin32Focus(act.ControlHwnd);
                return true;
            }
            finally
            {
                if (controlThread != currentThread) AttachThreadInput(currentThread, controlThread, false);
            }
        });
    }

    // UIA SetFocus can block for seconds on a cold provider. Run it through the
    // same bounded single-flight worker and stop waiting at the shared restore
    // deadline; the caller then fails closed without typing anywhere.
    private static bool TryBoundedUiaSetFocus(AutomationElement el, long deadline)
    {
        var remaining = deadline - Environment.TickCount64;
        if (remaining <= 0) return false;
        var waitMs = (int)Math.Min(remaining, FocusUiaWaitMs);
        return TryRunFocusWorker("uia-focus", waitMs, state =>
        {
            if (state.Cancelled) { Trace("focus worker cancelled kind=uia-focus before-set"); return false; }
            el.SetFocus();
            return true;
        });
    }

    /// <summary>
    /// Put keyboard focus back on the tracked field after the user clicked
    /// Pencraft's own non-activating card. Never takes focus from another app,
    /// never exceeds the internal 4.2 s budget, and fails closed when the field
    /// or control identity changed. Win32 activation/focus is preferred so a
    /// cold UIA provider cannot hold the action past the app's 6 s deadline.
    /// </summary>
    private static bool RestoreFieldFocus(ActiveControl act)
    {
        var started = Environment.TickCount64;
        var deadline = started + FocusRestoreBudgetMs;
        var attempts = 0;
        try
        {
            if (HasCurrentFieldFocus(act)) return true;
            if (!OwnOverlayOwnsFocus(act)) { Trace("restore no-own-overlay fg=" + GetForegroundWindow().ToInt64() + " top=" + act.TopHwndKey); return false; }
            var el = act.Element;
            if (el == null || !FieldTargetStillValid(act, requireCurrent: true)) { Trace("restore no-element-or-changed"); return false; }
            var triedUia = false;
            for (var attempt = 0; attempt < FocusRestoreAttempts && Environment.TickCount64 < deadline; attempt++)
            {
                attempts = attempt + 1;
                if (FieldTargetStillValid(act, requireCurrent: true))
                {
                    if (HasWin32FieldFocus(act)) { Trace("restore ok via=ready attempt=" + attempt + " ms=" + (Environment.TickCount64 - started)); return true; }
                    if (!act.OwnHwnd && HasCurrentFieldFocus(act)) { Trace("restore ok via=ready attempt=" + attempt + " ms=" + (Environment.TickCount64 - started)); return true; }
                }
                else
                {
                    Trace("restore target-changed attempt=" + attempt + " fg=" + GetForegroundWindow().ToInt64() + " top=" + act.TopHwndKey);
                    return false;
                }
                if (GetForegroundWindow() != act.TopHwnd && !OwnOverlayOwnsFocus(act))
                {
                    Trace("restore lost-own-overlay attempt=" + attempt + " fg=" + GetForegroundWindow().ToInt64());
                    return false;
                }
                if (GetForegroundWindow() != act.TopHwnd)
                {
                    // Foreground activation can block on a busy foreground window
                    // (for example Pencraft's own main thread while it services a
                    // UIA InvokePattern click). Run activation and its auto-focus
                    // wait inside the bounded single-flight worker so the whole
                    // restore stays inside its 4.2 s budget and a late activation
                    // is never reported as success.
                    var activateWait = (int)Math.Max(0, Math.Min(deadline - Environment.TickCount64, int.MaxValue));
                    if (activateWait <= 0) break;
                    var activated = TryRunFocusWorker("foreground", activateWait, state =>
                    {
                        if (state.Cancelled) { Trace("focus worker cancelled kind=foreground before-activate"); return false; }
                        if (!FieldTargetStillValid(act, requireCurrent: true) || !OwnOverlayOwnsFocus(act))
                        {
                            Trace("restore activate invalid-owner attempt=" + attempt + " fg=" + GetForegroundWindow().ToInt64());
                            return false;
                        }
                        if (!TrySetForeground(act.TopHwnd))
                        {
                            Trace("restore set-foreground-failed attempt=" + attempt);
                            return false;
                        }
                        // Foreground activation usually restores the last focused
                        // control in the target window. Let that happen before
                        // calling SetFocus.
                        var readyBy = Math.Min(deadline, Environment.TickCount64 + FocusAutoReadyMs);
                        while (true)
                        {
                            if (state.Cancelled) { Trace("focus worker cancelled kind=foreground after-activate"); return false; }
                            if (FieldTargetStillValid(act, requireCurrent: true) &&
                                (HasWin32FieldFocus(act) || (!act.OwnHwnd && HasCurrentFieldFocus(act)))) return true;
                            if (Environment.TickCount64 >= readyBy) return false;
                            Thread.Sleep(FocusPollStepMs);
                        }
                    });
                    if (activated)
                    {
                        Trace("restore ok via=foreground attempt=" + attempt + " ms=" + (Environment.TickCount64 - started));
                        return true;
                    }
                    if (Environment.TickCount64 >= deadline) break;
                    if (!FieldTargetStillValid(act, requireCurrent: true) || GetForegroundWindow() != act.TopHwnd)
                    {
                        Trace("restore activate-not-ready attempt=" + attempt + " fg=" + GetForegroundWindow().ToInt64() + " ms=" + (Environment.TickCount64 - started));
                        continue;
                    }
                }
                if (!FieldTargetStillValid(act, requireCurrent: true) || GetForegroundWindow() != act.TopHwnd)
                {
                    Trace("restore foreground-lost attempt=" + attempt + " fg=" + GetForegroundWindow().ToInt64());
                    continue;
                }
                if (act.OwnHwnd)
                {
                    if (TrySetWin32Focus(act, true, deadline) &&
                        WaitForFieldFocus(act, Math.Min(deadline, Environment.TickCount64 + FocusWin32ReadyMs), true))
                    {
                        Trace("restore ok via=win32-focus attempt=" + attempt + " ms=" + (Environment.TickCount64 - started));
                        return true;
                    }
                }
                else if (!triedUia)
                {
                    triedUia = true;
                    if (TryBoundedUiaSetFocus(el, deadline) &&
                        WaitForFieldFocus(act, Math.Min(deadline, Environment.TickCount64 + FocusWin32ReadyMs), true))
                    {
                        Trace("restore ok via=uia-focus attempt=" + attempt + " ms=" + (Environment.TickCount64 - started));
                        return true;
                    }
                }
                if (Environment.TickCount64 < deadline)
                    Thread.Sleep((int)Math.Min(40, Math.Max(0, deadline - Environment.TickCount64)));
            }
            var ok = FieldTargetStillValid(act, requireCurrent: true) &&
                (act.OwnHwnd ? HasWin32FieldFocus(act) : HasCurrentFieldFocus(act));
            Trace("restore failed elapsed=" + (Environment.TickCount64 - started) + " attempts=" + attempts + " fg=" + GetForegroundWindow().ToInt64() + " top=" + act.TopHwndKey + " ok=" + ok);
            return ok;
        }
        catch (Exception ex)
        {
            Trace("restore ex " + ex.Message + " elapsed=" + (Environment.TickCount64 - started));
            return false;
        }
    }

    private static bool IsIgnoredProcess(int pid)
    {
        try { return OwnPids.Contains(pid); } catch { return false; }
    }

    private static bool IsIgnored(string processName)
    {
        return !string.IsNullOrEmpty(processName) && (IgnoredProcesses.Contains(processName) || processName.Contains("pencraft", StringComparison.OrdinalIgnoreCase));
    }

    // ------------------------------------------------------------------ Rects

    private sealed class RectInfo
    {
        public Dips Control { get; init; }
        public Dips Clip { get; init; }
    }

    internal readonly record struct Dips(double X, double Y, double Width, double Height)
    {
        public bool Empty => Width <= 0.5 || Height <= 0.5;
    }

    private static RectInfo? BuildRects(AutomationElement element, IntPtr topHwnd)
    {
        double scale = 1.0;
        try
        {
            var dpi = GetDpiForWindow(topHwnd);
            if (dpi > 0) scale = dpi / 96.0;
        }
        catch { }

        double x, y, w, h;
        try
        {
            var r = element.Current.BoundingRectangle;
            if (r.IsEmpty || double.IsInfinity(r.X) || double.IsInfinity(r.Y)) return null;
            x = r.X; y = r.Y; w = r.Width; h = r.Height;
        }
        catch
        {
            return null;
        }
        if (w <= 0 || h <= 0 || x < -100000 || y < -100000) return null;

        // Clip to the visible viewport of the top-level window.
        double vx = x, vy = y, vw = w, vh = h;
        try
        {
            if (GetClientRect(topHwnd, out var client))
            {
                var pt = new POINT { X = 0, Y = 0 };
                if (ClientToScreen(topHwnd, ref pt))
                {
                    vx = Math.Max(x, pt.X);
                    vy = Math.Max(y, pt.Y);
                    double right = Math.Min(x + w, pt.X + client.Right);
                    double bottom = Math.Min(y + h, pt.Y + client.Bottom);
                    vw = Math.Max(0, right - vx);
                    vh = Math.Max(0, bottom - vy);
                }
            }
        }
        catch { }
        if (vw <= 0 || vh <= 0)
        {
            vx = x; vy = y; vw = w; vh = h;
        }

        var control = RoundDips(new Dips(x / scale, y / scale, w / scale, h / scale));
        var clip = RoundDips(new Dips(vx / scale, vy / scale, vw / scale, vh / scale));
        if (control.Empty) return null;
        return new RectInfo { Control = control, Clip = clip };
    }

    private static Dips RoundDips(Dips r)
    {
        return new Dips(Math.Round(r.X, 2), Math.Round(r.Y, 2), Math.Round(r.Width, 2), Math.Round(r.Height, 2));
    }

    private static Dictionary<string, object?> RectPayload(Dips r) => new()
    {
        ["x"] = r.X,
        ["y"] = r.Y,
        ["width"] = r.Width,
        ["height"] = r.Height,
    };

    private static Dips Intersect(Dips a, Dips b)
    {
        var x = Math.Max(a.X, b.X);
        var y = Math.Max(a.Y, b.Y);
        var right = Math.Min(a.X + a.Width, b.X + b.Width);
        var bottom = Math.Min(a.Y + a.Height, b.Y + b.Height);
        return new Dips(x, y, Math.Max(0, right - x), Math.Max(0, bottom - y));
    }

    // ------------------------------------------------------------------ Commands

    private static void HandleLine(string line, long receivedAt = 0)
    {
        string? id = null;
        try
        {
            using var doc = JsonDocument.Parse(line);
            var root = doc.RootElement;
            var cmd = root.TryGetProperty("cmd", out var cmdEl) ? cmdEl.GetString() ?? "" : "";
            if (root.TryGetProperty("id", out var idEl)) id = idEl.ValueKind == JsonValueKind.String ? idEl.GetString() : idEl.ToString();
            var cid = root.TryGetProperty("cid", out var cidEl) && cidEl.ValueKind == JsonValueKind.String ? cidEl.GetString() ?? "-" : "-";
            Trace("req cmd=" + cmd + " id=" + id + " cid=" + cid + " hold=" + _hold + " active=" + (_active == null ? "none" : _active.TopHwndKey + "/" + _active.FieldId));

            switch (cmd)
            {
                case "config":
                    HandleConfig(root);
                    if (id != null) RespondOk(id, new Dictionary<string, object?> { ["ok"] = true });
                    break;
                case "ping":
                    RespondOk(id, new Dictionary<string, object?> { ["pong"] = true, ["version"] = Version });
                    break;
                case "refresh":
                    lock (Gate)
                    {
                        _active = null;
                        RefreshFocusLocked(true);
                    }
                    RespondOk(id, new Dictionary<string, object?> { ["ok"] = true });
                    break;
                case "hold":
                    _hold = root.TryGetProperty("hold", out var holdEl) && holdEl.ValueKind == JsonValueKind.True;
                    if (!_hold) ScheduleFocus();
                    RespondOk(id, new Dictionary<string, object?> { ["ok"] = true, ["hold"] = _hold });
                    break;
                case "focus_field":
                    var focusStart = Environment.TickCount64;
                    var focusResult = HandleFocusField(root, cid);
                    Trace("focus_field done cid=" + cid + " ms=" + (Environment.TickCount64 - focusStart) + " ok=" + focusResult.GetValueOrDefault("ok") + " code=" + focusResult.GetValueOrDefault("code"));
                    RespondOk(id, focusResult);
                    break;
                case "get_span_rects":
                    RespondOk(id, HandleSpanRects(root));
                    break;
                case "replace_span":
                    var replaceStart = Environment.TickCount64;
                    var replaceResult = HandleReplaceSpan(root, cid, receivedAt);
                    Trace("replace_span done cid=" + cid + " ms=" + (Environment.TickCount64 - replaceStart) + " ok=" + replaceResult.GetValueOrDefault("ok") + " via=" + replaceResult.GetValueOrDefault("via") + " code=" + replaceResult.GetValueOrDefault("code") + " error=" + replaceResult.GetValueOrDefault("error") + " textLen=" + ((replaceResult.GetValueOrDefault("text") as string)?.Length ?? -1));
                    RespondOk(id, replaceResult);
                    break;
                case "paste_at_field":
                    RespondOk(id, HandlePasteAtField(root));
                    break;
                default:
                    if (id != null) RespondError(id, "unknown_command", "Unknown command.");
                    break;
            }
        }
        catch (Exception ex)
        {
            if (id != null) RespondError(id, "exception", ex.Message);
            Log("command: " + ex.Message);
        }
    }

    private static void HandleConfig(JsonElement root)
    {
        if (root.TryGetProperty("ownPids", out var pids) && pids.ValueKind == JsonValueKind.Array)
        {
            lock (Gate)
            {
                OwnPids.Clear();
                foreach (var item in pids.EnumerateArray())
                {
                    if (item.TryGetInt32(out var pid)) OwnPids.Add(pid);
                }
            }
        }
        if (root.TryGetProperty("ignoredProcesses", out var ignored) && ignored.ValueKind == JsonValueKind.Array)
        {
            lock (Gate)
            {
                IgnoredProcesses.Clear();
                IgnoredProcesses.Add("pencraft.exe");
                foreach (var item in ignored.EnumerateArray())
                {
                    var name = item.GetString();
                    if (!string.IsNullOrWhiteSpace(name)) IgnoredProcesses.Add(name.Trim());
                }
            }
        }
        ScheduleFocus();
    }

    private static Dictionary<string, object?> HandleSpanRects(JsonElement root)
    {
        var results = new List<Dictionary<string, object?>>();
        if (!root.TryGetProperty("spans", out var spans) || spans.ValueKind != JsonValueKind.Array)
        {
            return new Dictionary<string, object?> { ["rects"] = results };
        }

        lock (Gate)
        {
            var act = _active;
            if (act == null)
            {
                return new Dictionary<string, object?> { ["rects"] = results, ["active"] = false };
            }
            TextPattern? tp = null;
            try
            {
                if (act.Element != null && act.Element.TryGetCurrentPattern(TextPattern.Pattern, out var tpObj)) tp = tpObj as TextPattern;
            }
            catch { }
            if (tp == null)
            {
                return new Dictionary<string, object?> { ["rects"] = results, ["supportsTextPattern"] = false };
            }

            double scale = 1.0;
            try
            {
                var dpi = GetDpiForWindow(act.TopHwnd);
                if (dpi > 0) scale = dpi / 96.0;
            }
            catch { }

            foreach (var span in spans.EnumerateArray())
            {
                var spanId = span.TryGetProperty("id", out var sid) ? (sid.ValueKind == JsonValueKind.String ? sid.GetString() ?? "" : sid.ToString()) : "";
                if (spanId.Length == 0) continue;
                var start = span.TryGetProperty("start", out var s) && s.TryGetInt32(out var sv) ? sv : 0;
                var end = span.TryGetProperty("end", out var e) && e.TryGetInt32(out var ev) ? ev : 0;
                string? expected = span.TryGetProperty("text", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString() : null;
                var rects = new List<Dictionary<string, object?>>();
                if (start < 0 || end <= start || start > act.Text.Length || end > act.Text.Length)
                {
                    results.Add(new Dictionary<string, object?> { ["id"] = spanId, ["rects"] = rects });
                    continue;
                }
                try
                {
                    var range = BuildRange(tp, start, end);
                    var selected = range.GetText(-1);
                    if (expected != null && selected != expected)
                    {
                        results.Add(new Dictionary<string, object?> { ["id"] = spanId, ["rects"] = rects, ["mismatch"] = true });
                        continue;
                    }
                    var raw = range.GetBoundingRectangles();
                    if (raw != null)
                    {
                        foreach (var rect in raw)
                        {
                            var r = new Dips(rect.X / scale, rect.Y / scale, rect.Width / scale, rect.Height / scale);
                            if (r.Empty) continue;
                            var clipped = Intersect(r, act.ClipRect);
                            if (clipped.Empty) continue;
                            rects.Add(new Dictionary<string, object?>
                            {
                                ["x"] = Math.Round(clipped.X, 2),
                                ["y"] = Math.Round(clipped.Y, 2),
                                ["width"] = Math.Round(clipped.Width, 2),
                                ["height"] = Math.Round(clipped.Height, 2),
                            });
                        }
                    }
                }
                catch (Exception ex)
                {
                    Log("span rect: " + ex.Message);
                }
                results.Add(new Dictionary<string, object?> { ["id"] = spanId, ["rects"] = rects });
            }
        }
        return new Dictionary<string, object?> { ["rects"] = results, ["active"] = true };
    }

    /// <summary>
    /// Fast native check for the hover card: confirm the tracked field still
    /// has keyboard focus, or restore it from Pencraft's own non-activating
    /// overlay. Runs inside the sidecar so the card never waits on a new
    /// PowerShell process (which takes seconds on a cold or busy machine).
    /// </summary>
    private static Dictionary<string, object?> HandleFocusField(JsonElement root, string cid)
    {
        // Do not take Gate here: this command runs on a thread-pool thread while
        // the 150 ms poll timer also takes Gate, and holding Gate across the UIA
        // focus checks stalled the sidecar on the Windows VM. The field is
        // re-validated by TopHwndKey, stable field identity and every caller
        // checks focus again.
        var act = _active;
        if (act == null || act.Element == null) { Trace("focus_field cid=" + cid + " no_field"); return ErrorResult("no_field", "Click the original field and try again."); }
        if (IsBrowserProcessName(act.ProcessName)) { Trace("focus_field cid=" + cid + " browser_excluded proc=" + act.ProcessName); return ErrorResult("browser_excluded", "Browser fields are handled by the Pencraft extension."); }
        if (root.TryGetProperty("hwnd", out var hwndEl) && hwndEl.ValueKind == JsonValueKind.String)
        {
            var want = hwndEl.GetString() ?? "";
            if (want.Length > 0 && want != act.TopHwndKey) { Trace("focus_field cid=" + cid + " field_changed want=" + want + " active=" + act.TopHwndKey); return ErrorResult("field_changed", "The active field changed."); }
        }
        if (!FieldTargetStillValid(act, requireCurrent: true))
        {
            Trace("focus_field cid=" + cid + " target_changed top=" + act.TopHwndKey + " control=" + act.ControlHwnd.ToInt64());
            return ErrorResult("field_changed", "The active field changed.");
        }
        var has = HasCurrentFieldFocus(act);
        if (!has)
        {
            var owns = OwnOverlayOwnsFocus(act);
            var fg = GetForegroundWindow();
            Trace("focus_field cid=" + cid + " hasFocus=false ownsOverlay=" + owns + " fg=" + fg.ToInt64() + " top=" + act.TopHwndKey);
            if (owns) has = RestoreFieldFocus(act);
        }
        Trace("focus_field cid=" + cid + " result=" + has);
        if (has) return new Dictionary<string, object?> { ["ok"] = true };
        return ErrorResult("focus_failed", "Click the original field and try again.");
    }

    // The Win32 focus control of the foreground window is the ground truth for the
    // caret. UIA focus data can stay stale on WinForms edit controls after focus is
    // restored, which hid focus moves between fields of the same window.
    private static IntPtr FocusHwndOfWindow(IntPtr top)
    {
        try
        {
            if (top == IntPtr.Zero) return IntPtr.Zero;
            var tid = GetWindowThreadProcessId(top, out _);
            if (tid == 0) return IntPtr.Zero;
            var info = new GUITHREADINFO { cbSize = Marshal.SizeOf(typeof(GUITHREADINFO)) };
            if (GetGUIThreadInfo(tid, ref info)) return info.hwndFocus;
        }
        catch { }
        return IntPtr.Zero;
    }

    /// <summary>
    /// UIA InvokePattern activation can briefly leave no foreground window while the
    /// provider routes the click. The tracked field still owns keyboard focus during
    /// that transition, so allow the edit; any real foreground loss is rejected.
    /// </summary>
    private static bool InvokeTransitionKeepsField(ActiveControl act)
    {
        try
        {
            if (GetForegroundWindow() != IntPtr.Zero) { _emptyFgSince = 0; return false; }
            var element = act.Element;
            if (element == null || element.Current.IsPassword || IsSensitiveField(element)) return false;
            var winFocus = FocusHwndOfWindow(act.TopHwnd);
            var sameField = (act.OwnHwnd && act.ControlHwnd != IntPtr.Zero && winFocus == act.ControlHwnd) || element.Current.HasKeyboardFocus;
            if (!sameField) return false;
            var now = Environment.TickCount64;
            if (_emptyFgSince == 0) _emptyFgSince = now;
            if (now - _emptyFgSince > 1000) return false;
            return true;
        }
        catch
        {
            return false;
        }
    }

    // Edit operations need real keyboard focus on the tracked field (or the
    // brief UIA Invoke transition that still keeps keyboard focus there). Focus
    // on Pencraft's overlay is permission to restore, never permission to type.
    private static bool FieldFocusOkForEdit(ActiveControl act)
    {
        return HasCurrentFieldFocus(act) || InvokeTransitionKeepsField(act);
    }

    private static bool HasCurrentFieldFocus(ActiveControl act)
    {
        try
        {
            var element = act.Element;
            if (element == null || GetForegroundWindow() != act.TopHwnd) return false;
            var winFocus = FocusHwndOfWindow(act.TopHwnd);
            // Win32 focus is proof only for a field with its own HWND. For a no-HWND
            // field (WPF, WinUI) the top window being focused is not proof that the
            // field itself has keyboard focus.
            if (act.OwnHwnd && act.ControlHwnd != IntPtr.Zero && winFocus != IntPtr.Zero && winFocus == act.ControlHwnd) return true;
            if (element.Current.IsPassword) return false;
            var focused = AutomationElement.FocusedElement;
            if (focused == null) return false;
            var editable = FindEditable(focused);
            if (editable == null || !Automation.Compare(element, editable)) return false;
            var currentFocus = AutomationElement.FocusedElement;
            return currentFocus != null && Automation.Compare(focused, currentFocus) && !currentFocus.Current.IsPassword
                && GetForegroundWindow() == act.TopHwnd;
        }
        catch
        {
            return false;
        }
    }

    private static Dictionary<string, object?> HandlePasteAtField(JsonElement root)
    {
        var fieldId = root.TryGetProperty("fieldId", out var field) && field.ValueKind == JsonValueKind.String ? field.GetString() : null;
        var replace = root.TryGetProperty("replace", out var replaceProp) && replaceProp.ValueKind == JsonValueKind.True;
        lock (Gate)
        {
            var act = _active;
            if (act == null || act.Element == null || IsSensitiveField(act.Element) || act.FieldId != fieldId || !HasCurrentFieldFocus(act))
                return ErrorResult("field_changed", "Click the original text box and open Pencraft again.");
            if (IsBrowserProcessName(act.ProcessName))
            {
                Trace("paste_at_field browser_excluded proc=" + act.ProcessName);
                return ErrorResult("browser_excluded", "Browser fields are handled by the Pencraft extension.");
            }

            if (replace)
            {
                if (!SendControlKey(0x41 /* A */))
                    return ErrorResult("select_failed", "Pencraft could not select the field text.");
                Thread.Sleep(60);
                if (!HasCurrentFieldFocus(act))
                    return ErrorResult("field_changed", "Click the original text box and open Pencraft again.");
            }

            if (!SendControlKey(0x56 /* V */))
                return ErrorResult("paste_failed", "Pencraft could not paste the draft.");
            // Give the editor time to consume the clipboard before the parent restores it.
            Thread.Sleep(500);
            ScheduleRead();
            return new Dictionary<string, object?> { ["ok"] = true };
        }
    }

    private static bool SendControlKey(ushort key)
    {
        var inputs = new List<INPUT>(4);
        AddKey(inputs, 0x11 /* VK_CONTROL */, 0, false);
        AddKey(inputs, key, 0, false);
        AddKey(inputs, key, 0, true);
        AddKey(inputs, 0x11, 0, true);
        return SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf<INPUT>()) == (uint)inputs.Count;
    }

    // Main's replace deadline is 7 s. Stop before any write once the request has
    // used this much of it, so a hung target never receives a late edit after the
    // app has already reported a timeout. The budget starts when the line is read
    // from stdin, so queue and gate waits count against it.
    private const int ReplaceWriteBudgetMs = 5000;

    private static bool WithinWriteBudget(long writeDeadline, int marginMs)
    {
        return Environment.TickCount64 + marginMs < writeDeadline;
    }

    private static int BudgetedSendTimeout(long writeDeadline, int maxMs)
    {
        var remaining = writeDeadline - Environment.TickCount64;
        if (remaining <= 0) return 0;
        return (int)Math.Min(maxMs, remaining);
    }

    private static Dictionary<string, object?> WriteBudgetExhausted(string cid, string stage, long started)
    {
        Trace("replace_span cid=" + cid + " write-budget-exhausted stage=" + stage + " elapsed=" + (Environment.TickCount64 - started));
        return ErrorResult("timeout", "The field did not respond in time. Pencraft will check it again.");
    }

    private static Dictionary<string, object?> HandleReplaceSpan(JsonElement root, string cid, long receivedAt)
    {
        var start = root.TryGetProperty("start", out var s) && s.TryGetInt32(out var sv) ? sv : -1;
        var end = root.TryGetProperty("end", out var e) && e.TryGetInt32(out var ev) ? ev : -1;
        var expected = root.TryGetProperty("expectedText", out var expectedProp) && expectedProp.ValueKind == JsonValueKind.String ? expectedProp.GetString() ?? "" : null;
        var expectedFieldText = root.TryGetProperty("expectedFieldText", out var fieldProp) && fieldProp.ValueKind == JsonValueKind.String ? fieldProp.GetString() ?? "" : null;
        var replacement = root.TryGetProperty("replacement", out var rp) && rp.ValueKind == JsonValueKind.String ? rp.GetString() ?? "" : "";
        var wantField = root.TryGetProperty("fieldId", out var wf) && wf.ValueKind == JsonValueKind.String ? wf.GetString() ?? "" : "";
        var wantHwnd = root.TryGetProperty("hwnd", out var wh) && wh.ValueKind == JsonValueKind.String ? wh.GetString() ?? "" : "";
        var wantControl = root.TryGetProperty("controlHwnd", out var wc) && wc.ValueKind == JsonValueKind.String ? wc.GetString() ?? "" : "";
        if (start < 0 || end < start || expected == null || expectedFieldText == null)
            return ErrorResult("bad_request", "Missing span information.");
        Trace("replace_span cid=" + cid + " start=" + start + " end=" + end + " expectedLen=" + expected.Length + " fieldLen=" + expectedFieldText.Length + " replLen=" + replacement.Length + " hold=" + _hold + " target=" + wantField + "/" + wantHwnd + "/" + wantControl);
        var started = receivedAt > 0 ? receivedAt : Environment.TickCount64;
        var writeDeadline = started + ReplaceWriteBudgetMs;

        lock (Gate)
        {
            if (!WithinWriteBudget(writeDeadline, 300)) return WriteBudgetExhausted(cid, "enter", started);
            var act = _active;
            if (act == null) { Trace("replace_span cid=" + cid + " no_active_field"); return ErrorResult("no_active_field", "No active text field."); }
            if (IsBrowserProcessName(act.ProcessName))
            {
                Trace("replace_span cid=" + cid + " browser_excluded proc=" + act.ProcessName);
                return ErrorResult("browser_excluded", "Browser fields are handled by the Pencraft extension.");
            }
            var el = act.Element;
            if (el == null) { Trace("replace_span cid=" + cid + " no_element"); return ErrorResult("no_active_field", "No active text field."); }
            // Target identity: never write into a different field or control than
            // the one the suggestion was computed for.
            if ((wantField.Length > 0 || wantHwnd.Length > 0 || wantControl.Length > 0) &&
                ((wantField.Length > 0 && act.FieldId != wantField) ||
                 (wantHwnd.Length > 0 && act.TopHwndKey != wantHwnd) ||
                 (wantControl.Length > 0 && act.ControlHwnd.ToInt64().ToString() != wantControl)))
            {
                Trace("replace_span cid=" + cid + " target_mismatch want=" + wantField + "/" + wantHwnd + "/" + wantControl + " active=" + act.FieldId + "/" + act.TopHwndKey + "/" + act.ControlHwnd.ToInt64());
                return ErrorResult("field_changed", "The active text field changed.");
            }
            var focusedNow = HasCurrentFieldFocus(act);
            var ownsNow = OwnOverlayOwnsFocus(act);
            var transitionNow = InvokeTransitionKeepsField(act);
            if (el.Current.IsPassword || IsSensitiveField(el) || (!focusedNow && !ownsNow && !transitionNow))
            {
                Trace("replace_span cid=" + cid + " field_changed matched=" + el.Current.IsPassword + "/" + IsSensitiveField(el) + " focus=" + focusedNow + " owns=" + ownsNow + " transition=" + transitionNow);
                return ErrorResult("field_changed", "The active text field changed.");
            }

            // Clicking Pencraft's card can move UI Automation focus to the card
            // window. Put keyboard focus back on the tracked field before any
            // text is read, selected or typed. Never type into another app.
            if (!FieldFocusOkForEdit(act) && !RestoreFieldFocus(act) && !FieldFocusOkForEdit(act))
                return ErrorResult("focus_failed", "Click the original text box and try again.");

            string current;
            bool useTp;
            try { current = ReadText(el, out useTp); }
            catch (Exception readEx) { return ErrorResult("read_failed", readEx.Message); }

            // The document may have changed since the issues were computed. Reject the
            // whole action when either the complete field snapshot or the exact
            // expected span differs; accepting only the span would let a stale
            // card overwrite an unrelated concurrent edit.
            if (start > current.Length || end > current.Length || current.Substring(start, end - start) != expected ||
                NormalizeNewlines(current) != NormalizeNewlines(expectedFieldText))
            {
                act.Text = current;
                EmitTextChanged(act);
                return ErrorResult("text_changed", "The text changed. Pencraft will check it again.");
            }
            // The target can stall inside ReadText or range.Select while it is hung.
            // Once the request nears main's timeout, fail without selecting or writing.
            if (!WithinWriteBudget(writeDeadline, 300)) return WriteBudgetExhausted(cid, "before_select", started);

            if (useTp)
            {
                TextPattern? tp = null;
                try
                {
                    if (el.TryGetCurrentPattern(TextPattern.Pattern, out var tpObj)) tp = tpObj as TextPattern;
                }
                catch { }
                if (tp != null)
                {
                    try
                    {
                        var range = BuildRange(tp, start, end);
                        var selected = range.GetText(-1);
                        if (selected != expected)
                        {
                            return ErrorResult("range_mismatch", "That span could not be selected safely.");
                        }
                        range.Select();
                        Thread.Sleep(45);
                        if (!FieldFocusOkForEdit(act)) RestoreFieldFocus(act);
                        if (!FieldFocusOkForEdit(act))
                        {
                            Trace("replace_span cid=" + cid + " focus_failed hold=" + _hold + " active=" + (_active == null ? "none" : _active.FieldId));
                            return ErrorResult("focus_failed", "Click the original text box and try again.");
                        }
                        if (!ExactSelection(tp, range, expected))
                        {
                            Trace("replace_span cid=" + cid + " selection_changed");
                            return ErrorResult("selection_changed", "The selection changed. Pencraft will check it again.");
                        }
                        if (!WithinWriteBudget(writeDeadline, 250)) return WriteBudgetExhausted(cid, "before_native", started);
                        // Win32 edit controls (Edit, RichEdit, Windows 11 Notepad,
                        // WinForms RichTextBox): replace through the control itself so
                        // the fix is one undo step. Typed keys merge with earlier typing
                        // in RichEdit, and Ctrl+Z would erase the writer's draft.
                        if (TryNativeEditReplace(act, start, end, current, expected, replacement, writeDeadline, out var selectionChanged, out var nativeAttempted))
                        {
                            var expectedText = current.Substring(0, start) + replacement + current.Substring(end);
                            if (TryReadNativeEditText(act.ControlHwnd, writeDeadline, out var nativeText) && nativeText == expectedText)
                            {
                                act.Text = nativeText;
                                act.SupportsTextPattern = true;
                                EmitTextChanged(act);
                                Trace("replace_span cid=" + cid + " native_edit fast-readback ms=" + (Environment.TickCount64 - started));
                                return OkResult("native_edit", nativeText);
                            }
                            var nativeBudget = (int)Math.Min(3500, Math.Max(1200, writeDeadline - Environment.TickCount64));
                            if (WaitForExactReadback(current, start, end, replacement, act, writeDeadline, nativeBudget, out var nativeAfter))
                            {
                                act.Text = nativeAfter;
                                act.SupportsTextPattern = true;
                                EmitTextChanged(act);
                                return OkResult("native_edit", nativeAfter);
                            }
                            var observedNative = ReadText(el, out _);
                            if (observedNative != current)
                            {
                                act.Text = observedNative;
                                EmitTextChanged(act);
                            }
                            return ErrorResult("verify_failed", "The text did not change as expected. Pencraft will check it again.");
                        }
                        if (selectionChanged)
                            return ErrorResult("selection_changed", "The selection changed. Pencraft will check it again.");
                        if (nativeAttempted)
                        {
                            var attempted = ReadText(el, out _);
                            if (attempted != current)
                            {
                                act.Text = attempted;
                                EmitTextChanged(act);
                            }
                            return ErrorResult("verify_failed", "The editor did not confirm the correction in time. Check the text before trying again.");
                        }
                        if (!WithinWriteBudget(writeDeadline, 300)) return WriteBudgetExhausted(cid, "before_typed", started);
                        var sent = SendReplacement(act, replacement, writeDeadline);
                        var typedBudget = (int)Math.Min(3500, Math.Max(1200, writeDeadline - Environment.TickCount64));
                        if (sent && WaitForExactReadback(current, start, end, replacement, act, writeDeadline, typedBudget, out var after))
                        {
                            act.Text = after;
                            act.SupportsTextPattern = true;
                            EmitTextChanged(act);
                            return OkResult("textpattern", after);
                        }
                        var observed = ReadText(el, out _);
                        if (observed != current)
                        {
                            act.Text = observed;
                            EmitTextChanged(act);
                        }
                        if (!sent) return ErrorResult("send_failed", "Pencraft could not type the fix into this field.");
                        // The input was sent once. Never issue a second mutation through
                        // ValuePattern while queued input may still land.
                        return ErrorResult("verify_failed", "The editor did not confirm the correction in time. Check the text before trying again.");
                    }
                    catch (Exception tpEx)
                    {
                        Log("replace textpattern: " + tpEx.Message);
                        // Any TextPattern exception after selection/write may follow a
                        // partial mutation. Never fall through to ValuePattern.
                        return ErrorResult("verify_failed", "The editor did not confirm the correction. Check the text before trying again.");
                    }
                }
            }

            // ValuePattern fallback for controls that do not expose TextPattern.
            try
            {
                if (el.Current.IsPassword || IsSensitiveField(el) || !FieldFocusOkForEdit(act))
                    return ErrorResult("field_changed", "The active text field changed.");
                if (el.TryGetCurrentPattern(ValuePattern.Pattern, out var vpObj) && vpObj is ValuePattern vp && !vp.Current.IsReadOnly)
                {
                    if (!WithinWriteBudget(writeDeadline, 250)) return WriteBudgetExhausted(cid, "before_value", started);
                    var newValue = current.Substring(0, start) + replacement + current.Substring(end);
                    vp.SetValue(newValue);
                    Thread.Sleep(80);
                    var after = ReadText(el, out _);
                    if (after == newValue || VerifyReplaced(current, start, end, replacement, after))
                    {
                        act.Text = after;
                        EmitTextChanged(act);
                        return OkResult("value", after);
                    }
                    return ErrorResult("verify_failed", "The text did not change as expected.");
                }
            }
            catch (Exception valEx)
            {
                Log("replace value: " + valEx.Message);
                return ErrorResult("replace_failed", valEx.Message);
            }
            return ErrorResult("replace_failed", "This control does not let Pencraft change text in place.");
        }
    }

    private static bool ExactSelection(TextPattern pattern, TextPatternRange range, string expected)
    {
        try
        {
            var selected = pattern.GetSelection();
            return selected.Length == 1
                && selected[0].CompareEndpoints(TextPatternRangeEndpoint.Start, range, TextPatternRangeEndpoint.Start) == 0
                && selected[0].CompareEndpoints(TextPatternRangeEndpoint.End, range, TextPatternRangeEndpoint.End) == 0
                && selected[0].GetText(-1) == expected;
        }
        catch
        {
            return false;
        }
    }

    private static bool WaitForExactReadback(string before, int start, int end, string replacement, ActiveControl act, long writeDeadline, int timeoutMs, out string after)
    {
        after = before;
        var started = Environment.TickCount64;
        while (true)
        {
            if (!FieldFocusOkForEdit(act)) return false;
            try
            {
                after = ReadText(act.Element!, out _);
            }
            catch (Exception readEx)
            {
                Trace("readback-failed " + readEx.Message);
                return false;
            }
            if (VerifyReplaced(before, start, end, replacement, after)) return true;
            if (Environment.TickCount64 - started >= timeoutMs) return false;
            if (!WithinWriteBudget(writeDeadline, 100)) return false;
            Thread.Sleep((int)Math.Min(45, Math.Max(1, timeoutMs - (Environment.TickCount64 - started))));
        }
    }

    private static string NormalizeNewlines(string value) => value.Replace("\r\n", "\n").Replace('\r', '\n');

    // Exact read-back check: the whole document must equal the old prefix, the
    // replacement and the old suffix. Line-ending representation may change,
    // so a second check normalizes line endings on those exact three parts.
    private static bool VerifyReplaced(string before, int start, int end, string replacement, string after)
    {
        if (after == before) return false;
        if (start < 0 || end < start || end > before.Length) return false;
        if (after == before.Substring(0, start) + replacement + before.Substring(end)) return true;
        var normalized = NormalizeNewlines(before.Substring(0, start)) + NormalizeNewlines(replacement) + NormalizeNewlines(before.Substring(end));
        return NormalizeNewlines(after) == normalized;
    }

    private static bool IsNativeEditControl(IntPtr hwnd)
    {
        if (hwnd == IntPtr.Zero) return false;
        try
        {
            var sb = new StringBuilder(128);
            if (GetClassName(hwnd, sb, sb.Capacity) <= 0) return false;
            var cls = sb.ToString();
            return cls.IndexOf("edit", StringComparison.OrdinalIgnoreCase) >= 0;
        }
        catch
        {
            return false;
        }
    }

    private static bool TryNativeEditReplace(ActiveControl act, int start, int end, string current, string expected, string replacement, long writeDeadline, out bool selectionChanged, out bool nativeAttempted)
    {
        selectionChanged = false;
        nativeAttempted = false;
        try
        {
            var hwnd = act.ControlHwnd;
            if (!act.OwnHwnd || !IsNativeEditControl(hwnd)) return false;
            if (!FieldTargetStillValid(act, requireCurrent: true) || !FieldFocusOkForEdit(act))
            {
                Trace("native_edit refused focus=" + FieldFocusOkForEdit(act));
                return false;
            }
            if (!WithinWriteBudget(writeDeadline, 250))
            {
                Trace("native_edit refused write-budget stage=getsel");
                return false;
            }
            // Re-read the control's own selection just before writing. The UIA
            // range was verified and selected a few milliseconds earlier; if the
            // selection now differs in position, length or text, fail closed
            // instead of typing over a different same-length span.
            var expectedNorm = expected.Replace("\r\n", "\n").Replace('\r', '\n');
            var newlines = 0;
            foreach (var ch in expectedNorm) if (ch == '\n') newlines++;
            var getSelTimeout = BudgetedSendTimeout(writeDeadline, 1500);
            if (getSelTimeout <= 0) return false;
            var gotSel = SendMessageTimeout(hwnd, 0x00B0 /* EM_GETSEL */, IntPtr.Zero, IntPtr.Zero, SmtoAbortIfHung, (uint)getSelTimeout, out var packed);
            if (gotSel == IntPtr.Zero) { Trace("native_edit getsel-timeout"); return false; }
            var sel = packed.ToInt64();
            var selStart = (int)(sel & 0xFFFF);
            var selLen = (int)(((sel >> 16) & 0xFFFF) - (sel & 0xFFFF));
            Trace("native_edit getsel start=" + selStart + " len=" + selLen + " expected=" + expectedNorm.Length + "/" + (expectedNorm.Length + newlines));
            if (!NativeEditSelectionMatches(hwnd, selStart, selLen, expectedNorm, NativePrefixLength(current, start)))
            {
                selectionChanged = true;
                Trace("native_edit selection-mismatch start=" + selStart + " len=" + selLen);
                return false;
            }
            var text = replacement.Replace("\r\n", "\n").Replace('\r', '\n');
            if (!FieldTargetStillValid(act, requireCurrent: true) || !FieldFocusOkForEdit(act))
            {
                Trace("native_edit target-lost-before-write");
                return false;
            }
            if (!WithinWriteBudget(writeDeadline, 150))
            {
                Trace("native_edit target-lost-before-write write-budget");
                return false;
            }
            var replaceTimeout = BudgetedSendTimeout(writeDeadline, 1500);
            if (replaceTimeout <= 0) return false;
            nativeAttempted = true;
            // SendMessageTimeout: a hung target window must not block the sidecar
            // while Gate is held. wParam = TRUE records one undo action.
            var sent = SendMessageTimeout(hwnd, 0x00C2 /* EM_REPLACESEL */, new IntPtr(1), text.Replace("\n", "\r\n"), SmtoAbortIfHung, (uint)replaceTimeout, out _);
            Trace("native_edit replace sent=" + (sent != IntPtr.Zero));
            return sent != IntPtr.Zero;
        }
        catch (Exception ex)
        {
            Trace("native_edit ex " + ex.Message);
            return false;
        }
    }

    private static int NativePrefixLength(string text, int start)
    {
        if (start < 0 || start > text.Length) return -1;
        var prefix = text.Substring(0, start).Replace("\r\n", "\n").Replace('\r', '\n');
        var length = 0;
        foreach (var ch in prefix)
        {
            length += ch == '\n' ? 2 : 1;
        }
        return length;
    }

    private static bool NativeEditSelectionMatches(IntPtr hwnd, int selectionStart, int selectionLength, string expected, int expectedStart)
    {
        if (selectionStart < 0 || selectionLength < 0 || expectedStart < 0 || selectionStart != expectedStart) return false;
        var expectedLen = expected.Length;
        if (selectionLength != expectedLen && selectionLength != expectedLen + expected.Count(ch => ch == '\n')) return false;
        if (!TryReadNativeEditText(hwnd, Environment.TickCount64 + 300, out var all)) return false;
        if (selectionStart > all.Length || selectionStart + selectionLength > all.Length) return false;
        var actual = all.Substring(selectionStart, selectionLength);
        return actual == expected || NormalizeNewlines(actual) == NormalizeNewlines(expected);
    }

    // Immediate bounded read-back from a Win32 Edit/RichEdit control. GetWindowText
    // on another process's control sends WM_GETTEXT. Callers only accept the text
    // when it equals the exact expected document, so canonical TextPattern text is
    // never replaced with a line-ending variant.
    private static bool TryReadNativeEditText(IntPtr hwnd, long writeDeadline, out string text)
    {
        text = "";
        try
        {
            if (hwnd == IntPtr.Zero || !IsWindow(hwnd)) return false;
            var lenTimeout = BudgetedSendTimeout(writeDeadline, 300);
            if (lenTimeout <= 0) return false;
            var lenOk = SendMessageTimeout(hwnd, 0x000E /* WM_GETTEXTLENGTH */, IntPtr.Zero, IntPtr.Zero, SmtoAbortIfHung, (uint)lenTimeout, out var lenResult);
            if (lenOk == IntPtr.Zero) return false;
            var length = lenResult.ToInt64();
            if (length < 0 || length > MaxTextChars + 2) return false;
            var capacity = (int)length + 1;
            var sb = new StringBuilder(capacity);
            var textTimeout = BudgetedSendTimeout(writeDeadline, 300);
            if (textTimeout <= 0) return false;
            var ok = SendMessageTimeout(hwnd, 0x000D /* WM_GETTEXT */, new IntPtr(capacity), sb, SmtoAbortIfHung, (uint)textTimeout, out _);
            if (ok == IntPtr.Zero) return false;
            text = sb.ToString();
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static bool SendReplacement(ActiveControl act, string replacement, long writeDeadline)
    {
        var inputs = new List<INPUT>();
        var text = replacement.Replace("\r\n", "\n").Replace('\r', '\n');
        if (text.Length == 0)
        {
            AddKey(inputs, 0x08 /* VK_BACK */, 0x0E, false);
            AddKey(inputs, 0x08, 0x0E, true);
        }
        else
        {
            foreach (var ch in text)
            {
                if (ch == '\n')
                {
                    AddKey(inputs, 0x0D /* VK_RETURN */, 0x1C, false);
                    AddKey(inputs, 0x0D, 0x1C, true);
                }
                else if (ch == '\t')
                {
                    inputs.Add(UnicodeInput(ch, false));
                    inputs.Add(UnicodeInput(ch, true));
                }
                else
                {
                    inputs.Add(UnicodeInput(ch, false));
                    inputs.Add(UnicodeInput(ch, true));
                }
            }
        }
        const int chunkSize = 40;
        for (var i = 0; i < inputs.Count; i += chunkSize)
        {
            // A focus change in the middle of a replacement must stop the rest
            // of the input instead of typing it into another window.
            if (!FieldFocusOkForEdit(act)) return false;
            if (!WithinWriteBudget(writeDeadline, 150))
            {
                Trace("typed replace write-budget-exhausted");
                return false;
            }
            var count = Math.Min(chunkSize, inputs.Count - i);
            var chunk = inputs.GetRange(i, count).ToArray();
            if (SendInput((uint)count, chunk, Marshal.SizeOf<INPUT>()) != (uint)count) return false;
        }
        return true;
    }

    private static void AddKey(List<INPUT> list, ushort vk, ushort scan, bool up)
    {
        list.Add(new INPUT
        {
            type = 1,
            U = new InputUnion
            {
                ki = new KEYBDINPUT
                {
                    wVk = vk,
                    wScan = scan,
                    dwFlags = up ? 0x0002u : 0u,
                },
            },
        });
    }

    private static INPUT UnicodeInput(char ch, bool up)
    {
        return new INPUT
        {
            type = 1,
            U = new InputUnion
            {
                ki = new KEYBDINPUT
                {
                    wVk = 0,
                    wScan = ch,
                    dwFlags = 0x0004u | (up ? 0x0002u : 0u),
                },
            },
        };
    }

    private static TextPatternRange BuildRange(TextPattern tp, int start, int end)
    {
        var doc = tp.DocumentRange;
        var range = doc.Clone();
        range.MoveEndpointByRange(TextPatternRangeEndpoint.End, doc, TextPatternRangeEndpoint.Start);
        range.MoveEndpointByUnit(TextPatternRangeEndpoint.End, TextUnit.Character, end);
        range.MoveEndpointByUnit(TextPatternRangeEndpoint.Start, TextUnit.Character, start);
        return range;
    }

    private static Dictionary<string, object?> OkResult(string via, string? text)
    {
        var result = new Dictionary<string, object?> { ["ok"] = true, ["via"] = via };
        if (text != null) result["text"] = text;
        return result;
    }

    private static Dictionary<string, object?> ErrorResult(string code, string message)
    {
        return new Dictionary<string, object?> { ["ok"] = false, ["code"] = code, ["error"] = message };
    }

    private static void RespondOk(string? id, Dictionary<string, object?> result)
    {
        var payload = new Dictionary<string, object?> { ["id"] = id, ["ok"] = true, ["result"] = result };
        Trace("resp id=" + id + " ok=true okField=" + result.GetValueOrDefault("ok") + " via=" + result.GetValueOrDefault("via") + " code=" + result.GetValueOrDefault("code"));
        WriteLine(JsonSerializer.Serialize(payload, JsonOptions));
    }

    private static void RespondError(string id, string code, string message)
    {
        var payload = new Dictionary<string, object?> { ["id"] = id, ["ok"] = false, ["error"] = message, ["code"] = code };
        Trace("resp id=" + id + " ok=false code=" + code + " error=" + message);
        WriteLine(JsonSerializer.Serialize(payload, JsonOptions));
    }

    private static string Describe(Exception ex)
    {
        var parts = new List<string>();
        for (Exception? cur = ex; cur != null && parts.Count < 4; cur = cur.InnerException)
        {
            parts.Add(cur.GetType().Name + ": " + cur.Message);
        }
        return string.Join(" <- ", parts);
    }

    private static void Log(string message)
    {
        try { Console.Error.WriteLine("[pencraft-uia] " + message); } catch { }
    }

    private static readonly object TraceLock = new();

    /// <summary>Opt-in action trace to PENCRAFT_UIA_TRACE (one line per event). Never throws.</summary>
    private static void Trace(string message)
    {
        try
        {
            var path = Environment.GetEnvironmentVariable("PENCRAFT_UIA_TRACE");
            if (string.IsNullOrEmpty(path)) return;
            lock (TraceLock) System.IO.File.AppendAllText(path, DateTime.Now.ToString("HH:mm:ss.fff") + " uia " + message + "\n");
        }
        catch { }
    }

    // The field ID must stay the same while the same edit control is active.
    // A new ID for the same control made pending card actions fail with
    // "The active field changed." after focus was restored.
    private static string RuntimeIdKey(AutomationElement el)
    {
        // Test-only: lets the native suite exercise the no-RuntimeId ambiguity
        // guard (same-type no-HWND siblings) against real WPF controls, whose
        // provider always returns a RuntimeId. Inactive unless set.
        if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("PENCRAFT_UIA_TEST_EMPTY_RUNTIME_ID"))) return "";
        try { return string.Join(".", el.GetRuntimeId()); } catch { return ""; }
    }

    private static string StableFieldId(string identityKey)
    {
        if (!_fieldIds.TryGetValue(identityKey, out var id))
        {
            if (_fieldIds.Count > 512) _fieldIds.Clear();
            id = Guid.NewGuid().ToString("N");
            _fieldIds[identityKey] = id;
        }
        return id;
    }

    private sealed class ActiveControl
    {
        public IntPtr TopHwnd { get; init; }
        public string FieldId { get; init; } = "";
        public IntPtr ControlHwnd { get; init; }
        public bool OwnHwnd { get; init; }
        public string IdentityKey { get; init; } = "";
        public string TopHwndKey { get; init; } = "";
        public int Pid { get; init; }
        public string ProcessName { get; set; } = "";
        public string Title { get; set; } = "";
        public AutomationElement? Element { get; set; }
        public string RuntimeKey { get; set; } = "";
        public string Text { get; set; } = "";
        public bool SupportsTextPattern { get; set; }
        public bool SupportTextPattern2 { get; set; }
        public Dips ControlRect { get; set; }
        public Dips ClipRect { get; set; }
        public string ControlType { get; set; } = "";
        public long LastRectCheckTick { get; set; }
    }

    // ------------------------------------------------------------------ Win32 interop

    private delegate void WinEventDelegate(IntPtr hWinEventHook, uint eventType, IntPtr hwnd, int idObject, int idChild, uint dwEventThread, uint dwmsEventTime);

    [StructLayout(LayoutKind.Sequential)]
    private struct GUITHREADINFO
    {
        public int cbSize;
        public uint flags;
        public IntPtr hwndActive;
        public IntPtr hwndFocus;
        public IntPtr hwndCapture;
        public IntPtr hwndMenuOwner;
        public IntPtr hwndMoveSize;
        public IntPtr hwndCaret;
        public RECT rcCaret;
    }

    private struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct POINT
    {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MSG
    {
        public IntPtr hwnd;
        public uint message;
        public IntPtr wParam;
        public IntPtr lParam;
        public uint time;
        public POINT pt;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct KEYBDINPUT
    {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct InputUnion
    {
        [FieldOffset(0)] public KEYBDINPUT ki;
        [FieldOffset(0)] public MOUSEINPUT mi;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MOUSEINPUT
    {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct INPUT
    {
        public uint type;
        public InputUnion U;
    }

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")] private static extern bool GetGUIThreadInfo(uint idThread, ref GUITHREADINFO info);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll", EntryPoint = "SetFocus", SetLastError = true)]
    private static extern IntPtr SetWin32Focus(IntPtr hWnd);

    [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr hWnd);

    [DllImport("user32.dll")] private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")] private static extern bool BringWindowToTop(IntPtr hWnd);

    [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

    [DllImport("user32.dll")] private static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")] private static extern bool IsHungAppWindow(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    private static extern bool ClientToScreen(IntPtr hWnd, ref POINT lpPoint);

    [DllImport("user32.dll")]
    private static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);

    private const uint SmtoAbortIfHung = 0x0002;

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam, uint fuFlags, uint uTimeout, out IntPtr lpdwResult);

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint msg, IntPtr wParam, string lParam, uint fuFlags, uint uTimeout, out IntPtr lpdwResult);

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint msg, IntPtr wParam, StringBuilder lParam, uint fuFlags, uint uTimeout, out IntPtr lpdwResult);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern uint GetDpiForWindow(IntPtr hwnd);

    [DllImport("user32.dll")]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    [DllImport("user32.dll")]
    private static extern IntPtr SetWinEventHook(uint eventMin, uint eventMax, IntPtr hmodWinEventProc, WinEventDelegate lpfnWinEventProc, uint idProcess, uint idThread, uint dwFlags);

    [DllImport("user32.dll")]
    private static extern bool UnhookWinEvent(IntPtr hWinEventHook);

    [DllImport("user32.dll")]
    private static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

    [DllImport("user32.dll")]
    private static extern bool TranslateMessage(ref MSG lpMsg);

    [DllImport("user32.dll")]
    private static extern IntPtr DispatchMessage(ref MSG lpMsg);

    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
}
