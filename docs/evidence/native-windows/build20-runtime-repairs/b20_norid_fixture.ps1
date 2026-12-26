param([string]$Mode = 'two')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName PresentationCore
Add-Type -AssemblyName WindowsBase
$window = New-Object System.Windows.Window
$window.Title = 'Pencraft NoRid Fixture'
$window.WindowStartupLocation = 'Manual'
$window.Left = 60; $window.Top = 60; $window.Width = 1000; $window.Height = 560
$window.Background = [System.Windows.Media.Brushes]::White
$panel = New-Object System.Windows.Controls.StackPanel
$names = @('NoRid Single')
if ($Mode -eq 'two') { $names = @('NoRid A', 'NoRid B') }
foreach ($nm in $names) {
  $tb = New-Object System.Windows.Controls.TextBox
  $tb.Name = ($nm -replace ' ', '')
  [System.Windows.Automation.AutomationProperties]::SetName($tb, $nm)
  [System.Windows.Automation.AutomationProperties]::SetAutomationId($tb, $tb.Name)
  $tb.Text = 'Teh quick brown fox jump over the lazy dog. Then teh cat sleep.'
  $tb.FontFamily = New-Object System.Windows.Media.FontFamily('Consolas')
  $tb.FontSize = 18
  $tb.AcceptsReturn = $true
  $tb.TextWrapping = [System.Windows.TextWrapping]::NoWrap
  $tb.VerticalScrollBarVisibility = [System.Windows.Controls.ScrollBarVisibility]::Disabled
  $tb.Margin = New-Object System.Windows.Thickness(20, 40, 20, 20)
  $tb.Height = 190
  [void]$panel.Children.Add($tb)
}
$window.Content = $panel
$window.ShowDialog() | Out-Null
