$ErrorActionPreference = 'Continue'

$factions = [ordered]@{
    'cos'           = 'cities-of-sigmar'
    'dok'           = 'daughters-of-khaine'
    'fyreslayers'   = 'fyreslayers'
    'idk'           = 'idoneth-deepkin'
    'ko'            = 'kharadron-overlords'
    'lrl'           = 'lumineth-realm-lords'
    'seraphon'      = 'seraphon'
    'sylvaneth'     = 'sylvaneth'
    'boc'           = 'beasts-of-chaos'
    'bok'           = 'blades-of-khorne'
    'hos'           = 'hedonites-of-slaanesh'
    'fec'           = 'flesh-eater-courts'
    'nh'            = 'nighthaunt'
    'sbgl'          = 'soulblight-gravelords'
    'bonesplitterz' = 'bonesplitterz'
    'gg'            = 'gloomspite-gitz'
    'ironjawz'      = 'ironjawz'
    'kruleboyz'     = 'kruleboyz'
    'om'            = 'ogor-mawtribes'
    'sob'           = 'sons-of-behemat'
    'dot'           = 'disciples-of-tzeentch'
    'mon'           = 'maggotkin-of-nurgle'
    'skaven'        = 'skaven'
    'sce'           = 'stormcast-eternals'
    'std'           = 'slaves-to-darkness'
    'obr'           = 'ossiarch-bonereapers'
}

$results = @()
$i = 0
$total = $factions.Count

foreach ($entry in $factions.GetEnumerator()) {
    $i++
    $id = $entry.Key
    $slug = $entry.Value
    $url = "https://wahapedia.ru/aos4/factions/$slug/warscrolls.html"

    Write-Output "===================="
    Write-Output "[$i/$total] $id  ->  $slug"
    Write-Output "URL: $url"

    $start = Get-Date
    try {
        npx tsx scripts/parse-warscrolls.ts --url $url --faction $id 2>&1 | ForEach-Object { Write-Output $_ }
        $code = $LASTEXITCODE
    } catch {
        $code = -1
        Write-Output "EXCEPTION: $_"
    }
    $elapsed = [int]((Get-Date) - $start).TotalSeconds

    $status = if ($code -eq 0) { 'OK' } else { "FAIL (exit=$code)" }
    Write-Output "Result: $status in ${elapsed}s"
    $results += [PSCustomObject]@{ Faction = $id; Slug = $slug; Status = $status; Seconds = $elapsed }
}

Write-Output ""
Write-Output "==================== SUMMARY ===================="
$results | Format-Table -AutoSize | Out-String | Write-Output
