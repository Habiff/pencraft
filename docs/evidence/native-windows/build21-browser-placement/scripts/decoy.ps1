$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$form = New-Object System.Windows.Forms.Form
$form.Text = 'Pencraft Decoy'
$form.StartPosition = 'Manual'
$form.Location = New-Object System.Drawing.Point(120, 460)
$form.Size = New-Object System.Drawing.Size(640, 300)
$form.BackColor = [System.Drawing.Color]::White
# TopMost lets a real mouse click reach the decoy while the fixture is hung.
$form.TopMost = $true
$box = New-Object System.Windows.Forms.TextBox
$box.Multiline = $true
$box.AcceptsTab = $false
$box.Name = 'Decoy Box'
$box.AccessibleName = 'Decoy Box'
$box.Location = New-Object System.Drawing.Point(20, 30)
$box.Size = New-Object System.Drawing.Size(580, 200)
$box.Font = New-Object System.Drawing.Font('Consolas', 14)
$box.Text = 'Decoy guard marker stays exact.'
$form.Controls.Add($box)
[System.Windows.Forms.Application]::Run($form)
