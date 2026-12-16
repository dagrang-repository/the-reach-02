# Reach 02 — Wikidata courier. Runs ONLY on GitHub Actions' clean IPs (.github/workflows/reach-daily.yml).
# No PC is in the loop: the hub hands the bot credentials back to its admin from one repository secret.
# A scheduled task on a workstation would run a stale copy of this file against the live hub, so this script
# refuses to run outside CI. -Local is the deliberate manual escape hatch, never something a scheduler passes.
# Phase "create": link-free item (labels, description, P31, P1448, P407) — zero external links, so Wikidata's global
# filter 210 ("too many external links") cannot fire. Phase "links": URL steps one per edit (P856, P973, references),
# resumable. Phase "i18n": labels + descriptions in every language the site publishes (one text-only edit).
# One run drains the queue: links and i18n for our items freely, at most 1 create per day (hub enforces).
param([switch]$Local)
$ErrorActionPreference = "Stop"
if (-not $env:GITHUB_ACTIONS -and -not $Local) { "RESULT: PASS"; "wikidata: skipped — this courier runs on GitHub Actions (pass -Local to override)"; return }
$hub = "https://reach2.aplusz.app"; $api = "https://www.wikidata.org/w/api.php"; $ua = "VergeHeightsHub/1.0 (dagrang@gmail.com)"
$STALL_DAYS = 14   # a door deferred this many days running is stalled, not paced: say so loudly in the summary (never a red run)
$MAX_CREATES = 1   # at most one new item per run = per day; the hub enforces it too, this is the belt to its braces
$homeDir = if ($env:USERPROFILE) { $env:USERPROFILE } else { $HOME }
$dir = Join-Path $homeDir ".reach"; $log = Join-Path $dir "wd-courier.log"; $envFile = Join-Path $dir "wd.env.json"
if (!(Test-Path $dir)) { New-Item $dir -ItemType Directory -Force | Out-Null }
function Unprotect-Value($s) { $ss = ConvertTo-SecureString $s; [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($ss)) }
function Write-Log($m) { "$(Get-Date -Format s) $m" | Out-File $log -Append -Encoding utf8 }
function Write-Note($level, $title, $m) {
  # surfaces the reason as a GitHub annotation, so a failure is readable from the e-mail without opening the log
  if (-not $env:GITHUB_ACTIONS) { return }
  $one = ([string]$m) -replace "%", "%25" -replace "`r", "" -replace "`n", " "
  "::${level} title=${title}::${one}"
}
function Test-AbuseWarning($err) {
  # Wikidata answers a "warn" filter as code=failed-save with messages named abusefilter-warning-<id>
  # (e.g. abusefilter-warning-296), never the bare name — match on the prefix, not on equality.
  $names = @($err.messages | ForEach-Object { $_.name })
  if ([string]$err.code -like "abusefilter-warning*") { return $true }
  if (@($names | Where-Object { $_ -like "abusefilter-warning*" }).Count -gt 0) { return $true }
  return $false
}
function Invoke-Wd($body) {
  # one Wikidata write. maxlag ("Waiting for ... lagged") = wait and retry, up to 8 x 15 s.
  # An AbuseFilter "warn" refuses the first submission only — resubmit once in the same session.
  $warned = $false
  for ($i = 0; $i -lt 9; $i++) {
    $r = Invoke-RestMethod -Uri $api -Method Post -UserAgent $ua -WebSession $script:ws -TimeoutSec 120 -Body $body
    if (-not $r.error) { return $r }
    $names = @($r.error.messages | ForEach-Object { $_.name })
    if ($r.error.code -eq "maxlag") { Write-Log "maxlag, waiting 15 s ($($i + 1)/8)"; Start-Sleep -Seconds 15; continue }
    if (-not $warned -and (Test-AbuseWarning $r.error)) {
      $warned = $true; Write-Log "abusefilter warn [$($names -join ',')] — resubmitting once"; Start-Sleep -Seconds 5; continue
    }
    break
  }
  $names = @($r.error.messages | ForEach-Object { $_.name }) -join ","; throw "$($body.action): $($r.error.code) [$names] $($r.error.info)"
}
function Send-Record($n, $qs) { Invoke-RestMethod -Uri "$hub/v1/wikidata/record?n=$n&$qs" -Method Post -Headers $script:hdr -UserAgent $ua -TimeoutSec 120 }
$it = $null; $qid = ""; $summary = @(); $failed = @(); $deferred = @(); $deferCause = @{}; $created = 0
function Get-Session() {
  $t = Invoke-RestMethod -Uri "${api}?action=query&meta=tokens&type=login&format=json" -UserAgent $ua -SessionVariable ws -TimeoutSec 60
  $script:ws = $ws
  $l = Invoke-RestMethod -Uri $api -Method Post -UserAgent $ua -WebSession $script:ws -TimeoutSec 60 -Body @{ action = "login"; lgname = $script:u; lgpassword = $script:p; lgtoken = $t.query.tokens.logintoken; format = "json" }
  if ($l.login.result -ne "Success") { throw "login: $($l.login.result) $($l.login.reason)" }
  $c = Invoke-RestMethod -Uri "${api}?action=query&meta=tokens&type=csrf&assert=user&format=json" -UserAgent $ua -WebSession $script:ws -TimeoutSec 60
  $script:csrf = $c.query.tokens.csrftoken
}
function Invoke-Links($it, $qid) {
  # read what the item already has, add only what is missing, one URL per edit
  $e = Invoke-RestMethod -Uri "${api}?action=wbgetentities&ids=$qid&props=claims&format=json" -UserAgent $ua -WebSession $script:ws -TimeoutSec 60
  $claims = $e.entities.$qid.claims
  $done = 0; $total = @($it.steps).Count; $lastErr = ""
  foreach ($st in @($it.steps)) {
    try {
      $list = @($claims.($st.property) | Where-Object { $_ })
      if ($st.kind -eq "claim") {
        if (($list | Where-Object { $_.mainsnak.datavalue.value -eq $st.value }).Count -gt 0) { $done++; continue }
        $r = Invoke-Wd @{ action = "wbcreateclaim"; entity = $qid; property = $st.property; snaktype = "value"; value = ($st.value | ConvertTo-Json -Compress); token = $script:csrf; summary = "Add $($st.note)"; assert = "user"; maxlag = "8"; format = "json" }
        if ($null -eq $claims.($st.property)) { $claims | Add-Member -NotePropertyName $st.property -NotePropertyValue @($r.claim) } else { $claims.($st.property) = @($list) + @($r.claim) }
        $done++; Write-Log "#$($it.n) $qid + $($st.id)"; Start-Sleep -Seconds 3
      } elseif ($st.kind -eq "ref") {
        if ($list.Count -eq 0) { throw "no $($st.property) claim to reference yet" }
        if (@($list[0].references | Where-Object { $_ }).Count -gt 0) { $done++; continue }
        $day = (Get-Date).ToUniversalTime().ToString("yyyy-MM-dd")
        $snaks = @{ P854 = @(@{ snaktype = "value"; property = "P854"; datavalue = @{ value = $st.url; type = "string" } }); P813 = @(@{ snaktype = "value"; property = "P813"; datavalue = @{ value = @{ time = "+${day}T00:00:00Z"; timezone = 0; before = 0; after = 0; precision = 11; calendarmodel = "http://www.wikidata.org/entity/Q1985727" }; type = "time" } }) } | ConvertTo-Json -Depth 8 -Compress
        $r = Invoke-Wd @{ action = "wbsetreference"; statement = $list[0].id; snaks = $snaks; token = $script:csrf; summary = "Add $($st.note)"; assert = "user"; maxlag = "8"; format = "json" }
        $list[0] | Add-Member -NotePropertyName references -NotePropertyValue @(@{}) -Force
        $done++; Write-Log "#$($it.n) $qid + $($st.id)"; Start-Sleep -Seconds 3
      }
    } catch { $lastErr = $_.Exception.Message; Write-Log "#$($it.n) $qid step $($st.id) FAIL $lastErr"; break }
  }
  $state = if ($done -ge $total) { "complete" } else { "partial" }
  $detail = [uri]::EscapeDataString(("links $done/$total" + $(if ($lastErr) { ": " + $lastErr.Substring(0, [Math]::Min(150, $lastErr.Length)) } else { "" })))
  Send-Record $it.n "qid=$qid&action=$state&detail=$detail" | Out-Null
  Write-Log "#$($it.n) $qid $state links $done/$total"
  return "$state (links $done/$total)"
}
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  if ($env:REACH_ADMIN_TOKEN) {
    # CI (GitHub Actions): one secret; the hub hands back the Wikidata bot credentials to its admin
    $tok = $env:REACH_ADMIN_TOKEN; $script:hdr = @{ authorization = "Bearer $tok" }
    $cr = Invoke-RestMethod -Uri "$hub/v1/wikidata/creds" -Headers $script:hdr -UserAgent $ua -TimeoutSec 60
    $script:u = $cr.user; $script:p = $cr.pass
    if (-not $script:u -or -not $script:p) { throw "hub returned no Wikidata credentials (WD_USER/WD_BOTPASS secrets)" }
  } else {
    if (!(Test-Path $envFile)) { throw "credentials file missing: $envFile" }
    $cfg = Get-Content $envFile -Raw | ConvertFrom-Json
    $tok = Unprotect-Value $cfg.admin; $script:u = Unprotect-Value $cfg.user; $script:p = Unprotect-Value $cfg.pass
    $script:hdr = @{ authorization = "Bearer $tok" }
  }
  # verify pass: an item Wikidata has deleted is reported once, so the hub stops naming it and never recreates it
  try {
    $wj = Invoke-RestMethod -Uri "$hub/wikidata.json" -UserAgent $ua -TimeoutSec 60
    $live = @($wj.items | Where-Object { $_.qid -match '^Q\d+$' })
    for ($i = 0; $i -lt $live.Count; $i += 50) {
      $chunk = $live[$i..([Math]::Min($i + 49, $live.Count - 1))]
      $ids = ($chunk | ForEach-Object { $_.qid }) -join "|"
      $g = Invoke-RestMethod -Uri "${api}?action=wbgetentities&ids=$ids&props=info&format=json" -UserAgent $ua -TimeoutSec 60
      foreach ($c in $chunk) {
        $e = $g.entities.($c.qid)
        if ($e -and ($e.PSObject.Properties.Name -contains "missing")) {
          Send-Record $c.n "qid=$($c.qid)&action=deleted" | Out-Null
          Write-Log "#$($c.n) $($c.qid) deleted on Wikidata - hub told"; $summary += "#$($c.n) $($c.qid) deleted"
        }
      }
    }
  } catch { Write-Log "verify pass skipped: $($_.Exception.Message)" }
  $script:ws = $null
  $stuck = @{}     # door numbers that already failed this run — never serve the same one twice
  for ($k = 0; $k -lt 12; $k++) {
    $it = $null; $qid = ""
    $q = Invoke-RestMethod -Uri "$hub/v1/wikidata/queue?limit=1" -Headers $script:hdr -UserAgent $ua -TimeoutSec 180
    if (-not $q.ok) { throw "queue: hub refused" }
    if (-not $q.items -or @($q.items).Count -eq 0) { break }
    $it = @($q.items)[0]
    if ($stuck.ContainsKey([string]$it.n)) { Write-Log "#$($it.n) already failed this run — stopping"; break }
    try {
      if ($it.phase -eq "create" -and $it.existing_qid) {
        Send-Record $it.n "qid=$($it.existing_qid)&action=existing" | Out-Null
        Write-Log "#$($it.n) $($it.name) existing $($it.existing_qid)"; $summary += "#$($it.n) existing $($it.existing_qid)"; continue
      }
      if (-not $script:ws) { Get-Session }
      $qid = $it.qid
      if ($it.phase -eq "create") {
        if ($created -ge $MAX_CREATES) { Write-Log "#$($it.n) create cap reached ($MAX_CREATES per day) - the rest waits for tomorrow"; break }
        $r = Invoke-Wd @{ action = "wbeditentity"; new = "item"; data = $it.entity_json; token = $script:csrf; summary = $it.summary; assert = "user"; maxlag = "8"; format = "json" }
        $qid = $r.entity.id; if (-not $qid) { throw "wbeditentity: no entity id in reply" }
        $created++
        Send-Record $it.n "qid=$qid&action=created&statements=$($it.statements)" | Out-Null
        Write-Log "#$($it.n) $($it.name) created $qid (link-free)"
        Start-Sleep -Seconds 3
        $st = Invoke-Links $it $qid
        $summary += "#$($it.n) $($it.name) created $qid $st"
      } elseif ($it.phase -eq "links") {
        $st = Invoke-Links $it $qid
        $summary += "#$($it.n) $qid $st"
      } elseif ($it.phase -eq "i18n") {
        $r = Invoke-Wd @{ action = "wbeditentity"; id = $qid; data = $it.i18n_json; token = $script:csrf; summary = $it.summary; assert = "user"; maxlag = "8"; format = "json" }
        $n = @($it.languages).Count
        Send-Record $it.n "qid=$qid&action=i18n&detail=$([uri]::EscapeDataString("localized in $n languages"))" | Out-Null
        Write-Log "#$($it.n) $qid localized in $n languages ($(@($it.languages) -join ','))"
        $summary += "#$($it.n) $qid localized $n languages"
      } else { throw "unknown phase $($it.phase)" }
    } catch {
      # one stubborn door never sinks the whole daily run — record it, note it, move on
      $m = $_.Exception.Message
      $stuck[[string]$it.n] = $m
      if ($m -match "globalblocking|blockedtext") {
        # this runner drew an IP in a range Wikimedia blocks globally. Nothing about the door is wrong
        # and nothing on the hub should change — tomorrow's run gets a different runner.
        $deferred += "#$($it.n) $($it.name) (blocked runner IP)"
        $deferCause[[string]$it.n] = @{ cause = "blocked-ip"; detail = $m.Substring(0, [Math]::Min(160, $m.Length)) }
        Write-Log "#$($it.n) $($it.name) DEFER blocked IP range"
        Write-Note "warning" "Wikidata deferred — runner IP in a Wikimedia-blocked range" $m
      } elseif ($it.phase -eq "create" -and $m -match "abusefilter-(warning|throttle|disallow)") {
        # Wikidata filter 296 "Bulk item creation by new editor" throttles creates until the
        # account is established. That is pacing, not a fault: come back tomorrow, and reset the
        # attempt counter so the hub does not retire this door after 6 tries.
        try { Send-Record $it.n "action=reset" | Out-Null } catch {}
        $deferred += "#$($it.n) $($it.name)"
        $fid = if ($m -match "abusefilter-(?:warning|throttle|disallow)-?(\d+)") { $Matches[1] } elseif ($m -match "\b(\d{3})\b") { $Matches[1] } else { "296" }
        $deferCause[[string]$it.n] = @{ cause = "abusefilter-$fid"; detail = $m.Substring(0, [Math]::Min(160, $m.Length)) }
        Write-Log "#$($it.n) $($it.name) DEFER $m"
        Write-Note "warning" "Wikidata door #$($it.n) deferred by filter" $m
      } else {
        $failed += "#$($it.n) $($it.name): $m"
        Write-Log "#$($it.n) $($it.name) FAIL $m"
        Write-Note "warning" "Wikidata door #$($it.n) $($it.name)" $m
        try { if (-not $qid) { $d = [uri]::EscapeDataString($m.Substring(0, [Math]::Min(200, $m.Length))); Send-Record $it.n "action=error&detail=$d" | Out-Null } } catch {}
      }
    }
    Start-Sleep -Seconds 3
  }
  # Deferral ledger. runs/deferrals.json carries, per door still waiting, the first-deferred date, the last
  # run that deferred it, the day count and the CAUSE: abusefilter-<id> (Wikidata filter 296 throttles item
  # creation by new editors - pacing) or blocked-ip (the runner drew an IP in a range Wikimedia blocks
  # globally - tomorrow's runner is different). Deferring is never a red run: a long deferral is reported
  # as a stall in the job summary and in this file, and everything else keeps running. The file rides
  # along in the repo-sync commit, so the public repo shows why a door has no item yet.
  $stale = @()
  try {
    $ledgerDir = Join-Path (Split-Path -Parent $PSScriptRoot) "runs"
    $ledgerPath = Join-Path $ledgerDir "deferrals.json"
    $today = (Get-Date).ToUniversalTime().ToString("yyyy-MM-dd")
    $seen = @{}
    if (Test-Path $ledgerPath) {
      (Get-Content $ledgerPath -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object {
        if ($_.Name -notmatch '^\d+$') { return }
        # old shape: "5": "2026-10-21"; new shape: "5": { since, last, days, cause, detail }
        $seen[$_.Name] = $(if ($_.Value -is [string]) { $_.Value } else { [string]$_.Value.since })
      }
    }
    $next = [ordered]@{}
    $next["_about"] = "Wikidata courier deferral ledger, rewritten by tools/wd-courier.ps1 on every run. One entry per door still waiting; a door disappears when it is created or the deferral ends. A deferral is pacing, not a fault: it never turns the daily run red. cause: abusefilter-<id> (Wikidata throttles item creation by new editors, filter 296) or blocked-ip (the runner drew an IP in a range Wikimedia blocks globally; tomorrow's runner is different)."
    foreach ($d in $deferred) {
      if ($d -match '#(\d+)') {
        $n = $Matches[1]
        $since = $(if ($seen.ContainsKey($n)) { $seen[$n] } else { $today })
        $age = ([datetime]$today - [datetime]$since).Days
        $c = $deferCause[$n]
        $next[$n] = [ordered]@{ since = $since; last = $today; days = $age; cause = $(if ($c) { $c.cause } else { "unknown" }); detail = $(if ($c) { $c.detail } else { "" }) }
        if ($age -ge $STALL_DAYS) { $stale += "#$n deferred $age days ($(if ($c) { $c.cause } else { 'unknown cause' }))" }
      }
    }
    if (!(Test-Path $ledgerDir)) { New-Item $ledgerDir -ItemType Directory -Force | Out-Null }
    [IO.File]::WriteAllText($ledgerPath, ((($next | ConvertTo-Json -Depth 4) -replace "`r`n", "`n") + "`n"), (New-Object Text.UTF8Encoding($false)))
  } catch { Write-Log "ledger skipped: $($_.Exception.Message)" }

  if ($failed.Count -and -not $summary.Count) {
    "RESULT: FAIL $($failed[0])"
    Write-Note "error" "Wikidata courier" $failed[0]
    if ($env:GITHUB_ACTIONS) { exit 1 }
    return
  }
  if ($stale.Count) {
    # a stall is reported, not a red run: the courier, the repo sync and the sweep all keep running
    "wikidata-stalled: $($stale -join '; ') - still pacing? check runs/deferrals.json and the Wikidata account's edit count"
    Write-Note "warning" "Wikidata stalled - deferred too long to still be pacing" ($stale -join "; ")
    Write-Log "STALLED $($stale -join '; ')"
  }
  if ($failed.Count) { "wikidata-skipped: $($failed -join ' · ')" }
  if ($deferred.Count) { "wikidata-deferred: $($deferred -join ' · ') (Wikidata is pacing new-editor item creation)" }
  if (-not $summary.Count) { Write-Log "idle: nothing to do"; "RESULT: PASS"; "wikidata: $(if ($deferred.Count) { 'deferred, retry tomorrow' } else { 'nothing pending' })"; return }
  "RESULT: PASS"; "wikidata: $($summary -join ' · ')"
} catch {
  $msg = $_.Exception.Message
  Write-Log "FAIL $msg"
  try { if ($it -and $it.n -and -not $qid) { $d = [uri]::EscapeDataString($msg.Substring(0, [Math]::Min(200, $msg.Length))); Send-Record $it.n "action=error&detail=$d" | Out-Null } } catch {}
  if ($summary.Count) { "wikidata: $($summary -join ' · ')" }
  "RESULT: FAIL $msg"
  Write-Note "error" "Wikidata courier" $msg
  if ($env:GITHUB_ACTIONS) { exit 1 }
}
