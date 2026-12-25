Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName WindowsBase
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class Ui {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L; public int T; public int R; public int B; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Explicit)] public struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public INPUTUNION u; }
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int max);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern uint SendInput(uint n, INPUT[] inputs, int size);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint flags);
  [DllImport("user32.dll")] public static extern IntPtr GetCapture();
  public static string Children(int x, int y) {
    try {
      POINT p; p.X = x; p.Y = y; IntPtr h = WindowFromPoint(p);
      if (h == IntPtr.Zero) return "none";
      IntPtr root = GetAncestor(h, 2);
      var sb = new StringBuilder();
      EnumChildWindows(root, (ch, l) => {
        RECT r; GetWindowRect(ch, out r); var c = new StringBuilder(128); GetClassName(ch, c, 128);
        sb.Append((IsWindowVisible(ch) ? "V " : "H ") + ch.ToInt64() + " " + c + " " + r.L + "," + r.T + "," + (r.R - r.L) + "x" + (r.B - r.T) + "; ");
        return true;
      }, IntPtr.Zero);
      var rc = new StringBuilder(128); GetClassName(root, rc, 128);
      return "hit=" + h.ToInt64() + " root=" + root.ToInt64() + " " + rc + " children: " + sb;
    } catch (Exception ex) { return "err " + ex.Message; }
  }
  public static string WindowAt(int x, int y) {
    try {
      POINT p; p.X = x; p.Y = y;
      IntPtr h = WindowFromPoint(p);
      if (h == IntPtr.Zero) return "none";
      var sb = new StringBuilder(256); GetClassName(h, sb, 256);
      var tb = new StringBuilder(256); GetWindowText(h, tb, 256);
      uint pid; GetWindowThreadProcessId(h, out pid);
      IntPtr root = GetAncestor(h, 2);
      var cb = new StringBuilder(256); GetClassName(root, cb, 256);
      var rt = new StringBuilder(256); GetWindowText(root, rt, 256);
      IntPtr cap = GetCapture();
      return "hwnd=" + h.ToInt64() + " childClass=" + sb + " childText=" + tb + " root=" + root.ToInt64() + " rootClass=" + cb + " rootTitle=" + rt + " pid=" + pid + " capture=" + cap.ToInt64();
    } catch (Exception ex) { return "err " + ex.Message; }
  }
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  public static void TypeText(string text) {
    var list = new System.Collections.Generic.List<INPUT>();
    foreach (char ch in text) {
      if (ch == '\n') { AddVk(list, 0x0D, 0x1C, false); AddVk(list, 0x0D, 0x1C, true); continue; }
      if (ch == '\t') { AddVk(list, 0x09, 0x0F, false); AddVk(list, 0x09, 0x0F, true); continue; }
      var a = new INPUT { type = 1 }; a.u.ki.wScan = ch; a.u.ki.dwFlags = 4; list.Add(a);
      var b = new INPUT { type = 1 }; b.u.ki.wScan = ch; b.u.ki.dwFlags = 6; list.Add(b);
    }
    if (list.Count > 0) SendInput((uint)list.Count, list.ToArray(), Marshal.SizeOf(typeof(INPUT)));
  }
  static void AddVk(System.Collections.Generic.List<INPUT> list, ushort vk, ushort scan, bool up) {
    var i = new INPUT { type = 1 }; i.u.ki.wVk = vk; i.u.ki.wScan = scan; i.u.ki.dwFlags = up ? (uint)2 : 0; list.Add(i);
  }
  public static void Combo(byte mod, byte vk) {
    keybd_event(mod, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(35);
    keybd_event(vk, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(45);
    keybd_event(vk, 0, 2, UIntPtr.Zero); System.Threading.Thread.Sleep(35);
    keybd_event(mod, 0, 2, UIntPtr.Zero);
  }
  public static void Click(int x, int y) {
    SetCursorPos(x, y); System.Threading.Thread.Sleep(110);
    mouse_event(2, 0, 0, 0, UIntPtr.Zero); System.Threading.Thread.Sleep(55);
    mouse_event(4, 0, 0, 0, UIntPtr.Zero);
  }

  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int n);
  public static void MoveAbs(int x, int y) {
    int w = GetSystemMetrics(0), h = GetSystemMetrics(1);
    INPUT inp = new INPUT { type = 0 };
    inp.u.mi.dx = (int)Math.Round(x * 65535.0 / (w - 1));
    inp.u.mi.dy = (int)Math.Round(y * 65535.0 / (h - 1));
    inp.u.mi.dwFlags = 0x0001 | 0x8000;
    INPUT[] a = { inp };
    SendInput(1, a, Marshal.SizeOf(typeof(INPUT)));
  }
  public static void MoveSmooth(int x, int y) {
    POINT p; GetCursorPos(out p);
    for (int i = 1; i <= 10; i++) {
      SetCursorPos(p.X + (x - p.X) * i / 10, p.Y + (y - p.Y) * i / 10); System.Threading.Thread.Sleep(30);
    }
    SetCursorPos(x, y);
  }
}
"@
$script:LogFile = 'C:\PencraftTest\logs\ui.log'
function Log([string]$msg) {
  $line = ("{0:HH:mm:ss.fff} {1}" -f (Get-Date), $msg)
  try { Add-Content -Path $script:LogFile -Value $line } catch {}
  Write-Output $line
}
function Focus-Window([IntPtr]$h) {
  if ($h -eq [IntPtr]::Zero) { return $false }
  for ($i = 0; $i -lt 12; $i++) {
    if ([Ui]::GetForegroundWindow() -eq $h) { return $true }
    $fg = [Ui]::GetForegroundWindow()
    $procId = [uint32]0
    $fgThread = [Ui]::GetWindowThreadProcessId($fg, [ref]$procId)
    $cur = [Ui]::GetCurrentThreadId()
    if ($fgThread -ne 0) { [Ui]::AttachThreadInput($cur, $fgThread, $true) | Out-Null }
    [Ui]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
    [Ui]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
    [Ui]::BringWindowToTop($h) | Out-Null
    [Ui]::SetForegroundWindow($h) | Out-Null
    if ($fgThread -ne 0) { [Ui]::AttachThreadInput($cur, $fgThread, $false) | Out-Null }
    Start-Sleep -Milliseconds 80
  }
  return ([Ui]::GetForegroundWindow() -eq $h)
}
function Get-UiWindows() {
  $all = [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
  $out = @()
  foreach ($w in $all) { try { $out += $w } catch {} }
  return $out
}
function Describe-Windows() {
  $lines = @()
  foreach ($w in (Get-UiWindows)) {
    try {
      $r = $w.Current.BoundingRectangle
      $lines += ("{0} | pid={1} | {2},{3} {4}x{5}" -f $w.Current.Name, $w.Current.ProcessId, [int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height)
    } catch {}
  }
  return ($lines -join '; ')
}
function Find-NamedWindow([string]$name, [int]$timeoutMs = 0) {
  $deadline = (Get-Date).AddMilliseconds($timeoutMs)
  do {
    foreach ($w in (Get-UiWindows)) {
      try { if ($w.Current.Name -eq $name) { return $w } } catch {}
    }
    if ($timeoutMs -eq 0) { break }
    Start-Sleep -Milliseconds 100
  } while ((Get-Date) -lt $deadline)
  return $null
}
function Find-ByName([string]$name, [int]$timeoutMs = 0) {
  $deadline = (Get-Date).AddMilliseconds($timeoutMs)
  do {
    $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $name)
    $el = [System.Windows.Automation.AutomationElement]::RootElement.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
    if ($el -ne $null) { return $el }
    if ($timeoutMs -eq 0) { break }
    Start-Sleep -Milliseconds 120
  } while ((Get-Date) -lt $deadline)
  return $null
}
function Get-EditorText([string]$name) {
  $el = Find-ByName $name 3000
  if ($el -eq $null) { return '<editor not found>' }
  try {
    $tp = $el.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern)
    return $tp.DocumentRange.GetText(-1)
  } catch {
    try { return $el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch { return '<read failed: ' + $_.Exception.Message + '>' }
  }
}
function Get-EditorRect([string]$name) {
  $el = Find-ByName $name 3000
  if ($el -eq $null) { return $null }
  $r = $el.Current.BoundingRectangle
  return @([int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height)
}
function Get-Card() {
  $w = Find-NamedWindow 'Pencraft suggestion' 0
  if ($w -eq $null) { $w = Find-NamedWindow 'Pencraft' 0 }
  return $w
}
function Find-CardButton([string]$prefix, [int]$timeoutMs = 0) {
  $deadline = (Get-Date).AddMilliseconds($timeoutMs)
  do {
    foreach ($w in (Get-UiWindows)) {
      try {
        $nm = $w.Current.Name
        if ($nm -eq 'Pencraft suggestion' -or $nm -eq 'Pencraft') {
          $cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
          $btns = $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
          foreach ($b in $btns) {
            try { if ($b.Current.Name -like ($prefix + '*')) { return $b } } catch {}
          }
        }
      } catch {}
    }
    if ($timeoutMs -eq 0) { break }
    Start-Sleep -Milliseconds 120
  } while ((Get-Date) -lt $deadline)
  return $null
}
function Click-Element($el) {
  $r = $el.Current.BoundingRectangle
  $x = [int]($r.X + $r.Width / 2); $y = [int]($r.Y + $r.Height / 2)
  [Ui]::Click($x, $y)
  return @($x, $y)
}
function Get-PencraftPid() {
  $p = Get-Process -Name 'Pencraft' -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($p) { return $p.Id }
  return 0
}
function Find-Editor([string]$name, [int]$timeoutMs = 3000) {
  $deadline = (Get-Date).AddMilliseconds($timeoutMs)
  do {
    $win = Find-NamedWindow 'Pencraft Editor Fixture' 0
    if ($win -ne $null) {
      $nc = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $name)
      $dc = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Document)
      $ec = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
      $typeCond = New-Object System.Windows.Automation.OrCondition($dc, $ec)
      $cond = New-Object System.Windows.Automation.AndCondition($nc, $typeCond)
      $el = $win.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $cond)
      if ($el -ne $null) { return $el }
    }
    if ($timeoutMs -eq 0) { break }
    Start-Sleep -Milliseconds 120
  } while ((Get-Date) -lt $deadline)
  return $null
}
function Get-EditorText([string]$name) {
  $el = Find-Editor $name 3000
  if ($el -eq $null) { return '<editor not found>' }
  try {
    $tp = $el.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern)
    return $tp.DocumentRange.GetText(-1)
  } catch {
    try { return $el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch { return '<read failed: ' + $_.Exception.Message + '>' }
  }
}
function Get-EditorRect([string]$name) {
  $el = Find-Editor $name 3000
  if ($el -eq $null) { return $null }
  $r = $el.Current.BoundingRectangle
  return @([int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height)
}
