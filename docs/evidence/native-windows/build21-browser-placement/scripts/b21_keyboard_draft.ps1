$ErrorActionPreference = 'Continue'
. C:\PencraftTest\b17stress\b17common.ps1
$LogDir = 'C:\PencraftTest\logs\b21'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$script:LogFile = 'C:\PencraftTest\logs\b21\keyboard-draft-b21.log'
Remove-Item $script:LogFile -ErrorAction SilentlyContinue
Remove-Item C:\PencraftTest\state.txt -ErrorAction SilentlyContinue
Start-Transcript -Path C:\PencraftTest\logs\b21\runner-keyboard-draft-b21.log -Append
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
function FocusEd([string]$name) {
  $r = Get-EditorRect $name
  [Ui]::Click([int]($r[0] + 200), [int]($r[1] + 22))
  Start-Sleep -Milliseconds 350
}
function FocusInfo([string]$name) {
  $r = Get-EditorRect $name
  $at = [B17W32]::AtPoint([int]($r[0] + 200), [int]($r[1] + 22))
  $fg = [B17W32]::GetForegroundWindow().ToInt64()
  return "fg=$fg isFixture=$($fg -eq $script:fh.ToInt64()) at=$at"
}
$DRAFT = 'They shipped the draft yesterday.'
$TYPED = ' more'
$script:pass = 0; $script:fail = 0
function Record([string]$label, [bool]$ok, [string]$detail) {
  if ($ok) { $script:pass += 1 } else { $script:fail += 1 }
  Say ("CHECK name=$label result=" + $(if ($ok) { 'PASS' } else { 'FAIL' }) + " " + $detail)
}
try {
  Say ("KEYBOARD-DRAFT artifact uia=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\pencraft-uia.exe" -Algorithm SHA256).Hash + " asar=" + (Get-FileHash "$env:LOCALAPPDATA\Programs\Pencraft\resources\app.asar" -Algorithm SHA256).Hash)
  Say ("KEYBOARD-DRAFT begin " + (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ'))
  $w = Find-NamedWindow 'Pencraft Editor Fixture' 4000
  if ($null -eq $w) { Say 'KEYBOARD-DRAFT result=FAIL detail=fixture-not-found'; State 'DONE'; Stop-Transcript; exit }
  $script:fh = [IntPtr]$w.Current.NativeWindowHandle
  Focus-Window $script:fh | Out-Null
  # A draft that arrives the way a user pastes it, then typing, then one Ctrl+Z.
  foreach ($name in @('Editor A', 'Editor B')) {
    $setDraft = SetEd $name $DRAFT
    $draftNow = ReadEd $name
    FocusEd $name
    [Ui]::Combo(0x11, 0x23)
    Start-Sleep -Milliseconds 250
    $before = FocusInfo $name
    [Ui]::TypeText($TYPED)
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $typedText = ''
    for ($i = 0; $i -lt 100; $i++) { $typedText = ReadEd $name; if ($typedText -eq ($DRAFT + $TYPED)) { break }; Start-Sleep -Milliseconds 120 }
    $typedExact = ($typedText -eq ($DRAFT + $TYPED))
    $after = FocusInfo $name
    [Ui]::Combo(0x11, 0x5A)
    $swU = [Diagnostics.Stopwatch]::StartNew()
    $undoText = ''
    for ($u = 0; $u -lt 40; $u++) { $undoText = ReadEd $name; if ($undoText -ne $typedText) { break }; Start-Sleep -Milliseconds 80 }
    $undoMs = $swU.ElapsedMilliseconds
    $draftPreserved = ($undoText -eq $DRAFT)
    $ok = $setDraft -and ($draftNow -eq $DRAFT) -and $typedExact -and $draftPreserved -and ($before -match 'isFixture=True') -and ($after -match 'isFixture=True')
    Record ("K-$($name -replace ' ','-')-draft-typing-single-ctrl-z") $ok ("setDraft=$setDraft draftOk=$($draftNow -eq $DRAFT) typedExact=$typedExact typed=[$typedText] typedMs=$($sw.ElapsedMilliseconds) draftPreserved=$draftPreserved undoMs=$undoMs undoText=[$undoText] before=[$before] after=[$after]")
  }
  Say ("KEYBOARD-DRAFT SUMMARY pass=$($script:pass) fail=$($script:fail)")
} catch { Say ('KEYBOARD-DRAFT ERROR ' + $_.Exception.Message) }
State 'DONE'
Stop-Transcript
