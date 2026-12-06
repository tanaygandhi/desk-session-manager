# BYOB TV wake test (one TV, Windows)
#
# Checks the one thing that decides whether BYOB can switch a station's
# Android TV on and off from the cafe PC: once the TV is OFF, can the PC
# still reach it and wake it up?
#
# It uses Android's built-in network remote (ADB), the same signals as the
# remote's power button. Nothing is installed on the TV and nothing on the
# TV is changed. Results go to tv-wake-test-result.txt next to this file.
#
# Run it with run-tv-test.cmd (double-click). Steps: README.md.
# Plain ASCII on purpose: Windows PowerShell 5.1 misreads UTF-8 without a BOM.

$ErrorActionPreference = "Stop"
$here = $PSScriptRoot
$toolsDir = Join-Path $here "platform-tools"
$adb = Join-Path $toolsDir "adb.exe"
$resultFile = Join-Path $here "tv-wake-test-result.txt"
$log = New-Object System.Collections.Generic.List[string]

function Say([string]$text, [string]$color = "Gray") {
  Write-Host $text -ForegroundColor $color
  $log.Add($text)
}

function Ask-YesNo([string]$question) {
  while ($true) {
    $a = (Read-Host "$question (y/n)").Trim().ToLower()
    if ($a -eq "y" -or $a -eq "yes") { $log.Add("$question -> yes"); return $true }
    if ($a -eq "n" -or $a -eq "no") { $log.Add("$question -> no"); return $false }
  }
}

function Countdown([int]$seconds, [string]$what) {
  for ($s = $seconds; $s -gt 0; $s--) {
    Write-Progress -Activity $what -SecondsRemaining $s
    Start-Sleep -Seconds 1
  }
  Write-Progress -Activity $what -Completed
}

# Runs adb and returns its output as one string (never throws).
function Adb([string[]]$arguments) {
  $old = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  # "$_" turns adb's error lines into plain text (not PowerShell error records).
  try { return (((& $adb @arguments 2>&1) | ForEach-Object { "$_" }) -join "`n").Trim() }
  finally { $ErrorActionPreference = $old }
}

function Save-Result([string]$verdict) {
  $log.Add("")
  $log.Add("VERDICT: $verdict")
  $log | Set-Content -Path $resultFile -Encoding UTF8
  Write-Host ""
  Write-Host "Saved: $resultFile" -ForegroundColor Cyan
  Write-Host "Send that file (or paste its text) back in the chat." -ForegroundColor Cyan
}

Say "BYOB TV wake test - $(Get-Date -Format 'yyyy-MM-dd HH:mm')" "Cyan"
Say "PC: $env:COMPUTERNAME, Windows $([Environment]::OSVersion.Version)"
Say ""

# 1. Google's Android platform-tools (adb), from Google's own download.
if (-not (Test-Path $adb)) {
  Say "Downloading Google's Android platform-tools (one time, about 7 MB)..."
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $zip = Join-Path $here "platform-tools.zip"
  Invoke-WebRequest -UseBasicParsing `
    -Uri "https://dl.google.com/android/repository/platform-tools-latest-windows.zip" `
    -OutFile $zip
  Expand-Archive -Path $zip -DestinationPath $here -Force
  Remove-Item $zip
}
Say "adb: $((Adb @('version')).Split("`n")[0])"
Say ""

# 2. The TV's address.
$ip = ""
while ($ip -notmatch '^\d{1,3}(\.\d{1,3}){3}$') {
  $ip = (Read-Host "TV's IP address (TV: Settings > Network > your network), e.g. 192.168.1.23").Trim()
}
$target = "${ip}:5555"
Say "TV address: $target"

if (-not (Test-Connection -ComputerName $ip -Count 2 -Quiet)) {
  Say "The PC can't reach $ip. Check the TV is ON and on the same Wi-Fi/network as this PC." "Red"
  Save-Result "NOT REACHABLE - TV not on the same network as the PC (or wrong IP)"
  exit 1
}

# 3. Connect. The first time, the TV asks "Allow USB debugging?".
Say ""
Say "Connecting... If the TV shows 'Allow USB debugging?', tick 'Always allow from this computer' and press OK." "Yellow"
$state = ""
for ($i = 0; $i -lt 20 -and $state -ne "device"; $i++) {
  [void](Adb @("connect", $target))
  $state = Adb @("-s", $target, "get-state")
  if ($state -ne "device") { Start-Sleep -Seconds 3 }
}
if ($state -ne "device") {
  Say "Couldn't connect: $state" "Red"
  Say "On the TV: Developer options > USB debugging ON (and Network/ADB debugging ON if listed), then run this again." "Red"
  Save-Result "NO ADB - USB/network debugging is off or the popup wasn't accepted"
  exit 1
}
Say "Connected." "Green"

function Shell([string]$command) { return Adb @("-s", $target, "shell", $command) }

function Wakefulness {
  $m = [regex]::Match((Shell "dumpsys power"), "mWakefulness=(\w+)")
  if ($m.Success) { return $m.Groups[1].Value } else { return "unknown" }
}

function Reconnect([int]$tries) {
  for ($i = 0; $i -lt $tries; $i++) {
    [void](Adb @("disconnect", $target))
    [void](Adb @("connect", $target))
    if ((Adb @("-s", $target, "get-state")) -eq "device") { return $true }
    Start-Sleep -Seconds 3
  }
  return $false
}

# 4. What TV this is (for the BYOB set-up later).
$maker = Shell "getprop ro.product.manufacturer"
$model = Shell "getprop ro.product.model"
$android = Shell "getprop ro.build.version.release"
$mac = ""
foreach ($nic in @("wlan0", "eth0")) {
  $v = Shell "cat /sys/class/net/$nic/address"
  if ($v -match '^([0-9a-f]{2}:){5}[0-9a-f]{2}$') { $mac = $v; Say "Network: $nic, MAC $v"; break }
}
Say "TV: $maker $model, Android $android"
Say "Power state now: $(Wakefulness)"

function Send-WakeOnLan([string]$macAddress) {
  $bytes = $macAddress -split ":" | ForEach-Object { [Convert]::ToByte($_, 16) }
  [byte[]]$packet = (@([byte]0xFF) * 6) + ($bytes * 16)
  $udp = New-Object System.Net.Sockets.UdpClient
  $udp.EnableBroadcast = $true
  foreach ($port in 9, 7) {
    [void]$udp.Send($packet, $packet.Length, [System.Net.IPAddress]::Broadcast, $port)
  }
  $udp.Close()
}

# Wakes the TV over ADB (wake, then the power key as a fallback). Returns how, or "".
function Try-Wake {
  [void](Shell "input keyevent 224")   # KEYCODE_WAKEUP
  Start-Sleep -Seconds 5
  $now = Wakefulness
  if ($now -eq "Awake") { return "wake signal" }
  # The power key toggles, so press it only when the TV says it's asleep.
  if ($now -ne "Asleep" -and $now -ne "Dozing") { return "wake signal (state unknown)" }
  [void](Shell "input keyevent 26")    # KEYCODE_POWER
  Start-Sleep -Seconds 5
  if ((Wakefulness) -eq "Awake") { return "power key" }
  return ""
}

# 5. Test A: BYOB switches the TV off, waits, switches it on.
Say ""
Say "TEST A: BYOB turns the TV off, waits 2 minutes, then turns it on." "Cyan"
[void](Shell "input keyevent 223")     # KEYCODE_SLEEP
Start-Sleep -Seconds 5
Say "Power state after OFF signal: $(Wakefulness)"
$offA = Ask-YesNo "Is the TV screen OFF now?"
Countdown 120 "Leaving the TV off for 2 minutes"
$reachA = Reconnect 5
Say "Reachable after 2 minutes off: $reachA"
$howA = ""
if ($reachA) { $howA = Try-Wake }
$onA = Ask-YesNo "Did the TV screen come back ON?"
Say "Test A: off=$offA, reachable=$reachA, woke by=$howA, screen on=$onA"

# 6. Test B: staff switch it off with the remote (deeper standby), 5 minutes.
Say ""
Say "TEST B: switch the TV OFF WITH THE REMOTE now (normal power button press)." "Cyan"
[void](Read-Host "Press Enter here once the TV is off")
Countdown 300 "Leaving the TV off for 5 minutes"
$reachB = Reconnect 5
$howB = ""
if ($reachB) {
  $howB = Try-Wake
} elseif ($mac) {
  Say "Not reachable over the network. Trying Wake-on-LAN to $mac..."
  Send-WakeOnLan $mac
  Countdown 30 "Waiting for Wake-on-LAN"
  if (Reconnect 5) { $howB = "Wake-on-LAN"; $reachB = $true }
}
Say "Reachable after 5 minutes off with the remote: $reachB"
$onB = Ask-YesNo "Did the TV screen come back ON?"
Say "Test B: reachable=$reachB, woke by=$howB, screen on=$onB"

# 7. Verdict.
Say ""
if ($onA -and $onB) {
  Save-Result "PASS - BYOB can switch this TV on and off from the PC ($maker $model)"
} elseif ($onA) {
  Save-Result "PARTIAL - BYOB's own OFF/ON works; after a remote power-off the TV drops off the network. Turn on the TV's network standby setting and run again."
} else {
  Save-Result "FAIL - the TV can't be woken from the PC once off. Turn on the TV's network standby setting (see README) and run again."
}
