# Pencraft Windows helper. Runs under Windows PowerShell (STA) and performs
# the small native steps Electron cannot do by itself: copy the selection,
# focus the previous window, paste the replacement, and restore the clipboard.
# Input arrives as base64 JSON on stdin (no environment variable length limit).
# Output is one JSON line.

param([string]$Command = $env:PENCRAFT_HELPER_CMD)

$ErrorActionPreference = 'Stop'
try {
  [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
  $OutputEncoding = [Console]::OutputEncoding
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class PencraftNative {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
  [DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
}
"@
} catch {
  [Console]::Out.WriteLine((@{ ok = $false; code = 'init_failed'; error = "The Windows helper could not start: $($_.Exception.Message)" } | ConvertTo-Json -Compress))
  exit 0
}

function Write-Result($value) {
  [Console]::Out.WriteLine(($value | ConvertTo-Json -Compress -Depth 6))
}

function Get-Clip-Text {
  try { return [Windows.Forms.Clipboard]::GetText([Windows.Forms.TextDataFormat]::UnicodeText) } catch { return $null }
}

function Set-Clip-Text([string]$value) {
  if ($null -eq $value -or $value.Length -eq 0) {
    [Windows.Forms.Clipboard]::Clear()
  } else {
    [Windows.Forms.Clipboard]::SetText($value, [Windows.Forms.TextDataFormat]::UnicodeText)
  }
}

function Send-CtrlKey([byte]$vk) {
  [PencraftNative]::keybd_event(0x11, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 25
  [PencraftNative]::keybd_event($vk, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 35
  [PencraftNative]::keybd_event($vk, 0, 2, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 25
  [PencraftNative]::keybd_event(0x11, 0, 2, [UIntPtr]::Zero)
}

function Focus-Window([IntPtr]$hwnd) {
  if (-not [PencraftNative]::IsWindow($hwnd)) { return $false }
  if ([PencraftNative]::IsIconic($hwnd)) { [PencraftNative]::ShowWindow($hwnd, 9) | Out-Null }
  for ($i = 0; $i -lt 15; $i++) {
    if ([PencraftNative]::GetForegroundWindow() -eq $hwnd) { return $true }
    $fg = [PencraftNative]::GetForegroundWindow()
    [uint32]$procId = 0
    $fgThread = [PencraftNative]::GetWindowThreadProcessId($fg, [ref]$procId)
    $curThread = [PencraftNative]::GetCurrentThreadId()
    if ($fgThread -ne 0) { [PencraftNative]::AttachThreadInput($curThread, $fgThread, $true) | Out-Null }
    # A tap of Alt releases the Windows foreground lock for this switch.
    [PencraftNative]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
    [PencraftNative]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
    [PencraftNative]::BringWindowToTop($hwnd) | Out-Null
    [PencraftNative]::SetForegroundWindow($hwnd) | Out-Null
    if ($fgThread -ne 0) { [PencraftNative]::AttachThreadInput($curThread, $fgThread, $false) | Out-Null }
    Start-Sleep -Milliseconds 80
  }
  return ([PencraftNative]::GetForegroundWindow() -eq $hwnd)
}

$command = if ($Command) { $Command.ToLowerInvariant() } else { '' }
$payload = $null
try {
  $rawInput = [Console]::In.ReadToEnd()
  if ($rawInput -and $rawInput.Trim().Length -gt 0) {
    $json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($rawInput.Trim()))
    $payload = $json | ConvertFrom-Json
  }
} catch {
  Write-Result @{ ok = $false; code = 'bad_payload'; error = 'The helper received an invalid request.' }
  exit 0
}

try {
  switch ($command) {
    'ping' {
      Write-Result @{ ok = $true; command = 'ping'; version = 1 }
    }

    'capture' {
      $hwnd = [PencraftNative]::GetForegroundWindow()
      if ($hwnd -eq [IntPtr]::Zero) {
        Write-Result @{ ok = $false; code = 'no_window'; error = 'No active app was found. Click your app and try again.' }
        exit 0
      }

      # Let the user release the shortcut keys before sending Ctrl+C.
      $releaseDeadline = (Get-Date).AddMilliseconds(700)
      while ((Get-Date) -lt $releaseDeadline) {
        $down = $false
        foreach ($key in 0x10, 0x11, 0x12, 0x5B, 0x5C, 0x20) {
          if (([PencraftNative]::GetAsyncKeyState($key) -band 0x8000) -ne 0) { $down = $true }
        }
        if (-not $down) { break }
        Start-Sleep -Milliseconds 25
      }
      Start-Sleep -Milliseconds 70

      $before = Get-Clip-Text
      $seq = [PencraftNative]::GetClipboardSequenceNumber()
      Send-CtrlKey 0x43

      $copied = $null
      $deadline = (Get-Date).AddMilliseconds(1500)
      while ((Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 50
        if ([PencraftNative]::GetClipboardSequenceNumber() -ne $seq) {
          $current = Get-Clip-Text
          if ($null -ne $current -and $current.Trim().Length -gt 0) { $copied = $current; break }
        }
      }

      if ($null -eq $copied) {
        Write-Result @{ ok = $false; code = 'no_selection'; error = 'No text was copied. Select text in your app first, then press the shortcut.'; hwnd = $hwnd.ToInt64().ToString() }
        exit 0
      }
      Write-Result @{ ok = $true; hwnd = $hwnd.ToInt64().ToString(); text = $copied; clipboardBefore = $before }
    }

    'replace' {
      $hwnd = [IntPtr][int64]$payload.hwnd
      $text = [string]$payload.text
      if (-not [PencraftNative]::IsWindow($hwnd)) {
        Write-Result @{ ok = $false; code = 'window_gone'; error = 'The app you selected text in was closed. Nothing was replaced.' }
        exit 0
      }
      if (-not (Focus-Window $hwnd)) {
        Write-Result @{ ok = $false; code = 'focus_failed'; error = 'Pencraft could not return focus to your app. Click your app, select the text again, and retry.' }
        exit 0
      }
      Start-Sleep -Milliseconds 90
      if ([PencraftNative]::GetForegroundWindow() -ne $hwnd) {
        Write-Result @{ ok = $false; code = 'focus_failed'; error = 'Another window took focus, so nothing was pasted. Select the text again and retry.' }
        exit 0
      }

      $previous = Get-Clip-Text
      Set-Clip-Text $text
      Start-Sleep -Milliseconds 70
      if ($payload.selectAll -eq $true) {
        Send-CtrlKey 0x41
        Start-Sleep -Milliseconds 60
      }
      Send-CtrlKey 0x56
      Start-Sleep -Milliseconds 500

      # Give the clipboard back if the pasted text is still on it.
      if ($null -ne $previous) {
        try {
          $current = Get-Clip-Text
          if ($current -eq $text) { Set-Clip-Text $previous }
        } catch { }
      }
      Write-Result @{ ok = $true; code = 'replaced' }
    }

    'focus' {
      $hwnd = [IntPtr][int64]$payload.hwnd
      if (-not [PencraftNative]::IsWindow($hwnd)) {
        Write-Result @{ ok = $false; code = 'window_gone'; error = 'That app was closed.' }
        exit 0
      }
      if (Focus-Window $hwnd) { Write-Result @{ ok = $true } } else { Write-Result @{ ok = $false; code = 'focus_failed'; error = 'Pencraft could not return focus to your app.' } }
    }

    'restoreClipboard' {
      try {
        $expected = [string]$payload.expected
        if ($null -ne $payload.restore) {
          $current = Get-Clip-Text
          if ($current -eq $expected) { Set-Clip-Text ([string]$payload.restore) }
        }
        Write-Result @{ ok = $true }
      } catch {
        Write-Result @{ ok = $false; error = $_.Exception.Message }
      }
    }

    default {
      Write-Result @{ ok = $false; code = 'bad_command'; error = "Unknown helper command: $command" }
    }
  }
} catch {
  Write-Result @{ ok = $false; code = 'helper_error'; error = $_.Exception.Message }
}
exit 0
