# Windows notification from TROPICIEL_NOTE_TITLE and TROPICIEL_NOTE_TEXT; a click opens the board.
$ErrorActionPreference = "Stop"
[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null
$title = [Security.SecurityElement]::Escape($env:TROPICIEL_NOTE_TITLE)
$text = [Security.SecurityElement]::Escape($env:TROPICIEL_NOTE_TEXT)
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml("<toast activationType='protocol' launch='http://127.0.0.1:3100/?tab=today'><visual><binding template='ToastGeneric'><text>$title</text><text>$text</text></binding></visual></toast>")
# Shown under PowerShell's name: an app of its own would need an installer.
$app = "{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe"
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($app).Show((New-Object Windows.UI.Notifications.ToastNotification $xml))
