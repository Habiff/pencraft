$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase
$window = New-Object System.Windows.Window
$window.Title = 'Pencraft WPF Fixture'
$window.WindowStartupLocation = 'Manual'
$window.Left = 60; $window.Top = 60; $window.Width = 1000; $window.Height = 560
$window.Background = [System.Windows.Media.Brushes]::White
$tb = New-Object System.Windows.Controls.TextBox
$tb.Name = 'WpfEditor'
[System.Windows.Automation.AutomationProperties]::SetName($tb, 'WPF Editor')
[System.Windows.Automation.AutomationProperties]::SetAutomationId($tb, 'WpfEditor')
$tb.Text = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
$tb.FontFamily = New-Object System.Windows.Media.FontFamily('Consolas')
$tb.FontSize = 18
$tb.AcceptsReturn = $true
$tb.TextWrapping = [System.Windows.TextWrapping]::NoWrap
$tb.VerticalScrollBarVisibility = [System.Windows.Controls.ScrollBarVisibility]::Disabled
$tb.Margin = New-Object System.Windows.Thickness(20, 40, 20, 20)
$tb.Height = 200
$tb.VerticalAlignment = [System.Windows.VerticalAlignment]::Top
$tb.HorizontalAlignment = [System.Windows.HorizontalAlignment]::Stretch
$window.Content = $tb
$window.ShowDialog() | Out-Null
