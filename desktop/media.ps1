# Pauses what plays on this computer while the user speaks (media.js), over the system's media controls: the players
# that show up in the volume flyout, such as Spotify or a browser. Windows PowerShell 5.1, which reads WinRT types itself.
# One run is one recording: it pauses, waits for a line or the end of its input, and lets exactly those players go on.
# The end of the input also comes when the app quits or crashes, so the music never stays off.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1

function Wait-Operation($operation, [type]$type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
    if (-not $task.Wait(3000)) { throw 'The media controls do not answer' }
    $task.Result
}

$manager = Wait-Operation ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$paused = @()
foreach ($session in $manager.GetSessions()) {
    # One player that refuses must not keep the others from pausing, or from going on below
    try {
        if ("$($session.GetPlaybackInfo().PlaybackStatus)" -ne 'Playing') { continue }
        if (Wait-Operation ($session.TryPauseAsync()) ([bool])) { $paused += $session }
    } catch { [Console]::Error.WriteLine($_.Exception.Message) }
}
[Console]::Out.WriteLine("paused $($paused.Count)")

$null = [Console]::In.ReadLine()

foreach ($session in $paused) {
    try {
        # Stopped or started by the user meanwhile: left as it is
        if ("$($session.GetPlaybackInfo().PlaybackStatus)" -eq 'Paused') { $null = Wait-Operation ($session.TryPlayAsync()) ([bool]) }
    } catch { [Console]::Error.WriteLine($_.Exception.Message) }
}
