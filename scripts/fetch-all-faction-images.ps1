$ErrorActionPreference = 'Continue'

# Lista en orden de ejecución. Stormcast primero porque ya está medio corrido
# (los 20 primeros con el fix nuevo) — el resto skipea lo que ya existe.
$factions = @(
    'sce', 'cos', 'dok', 'fyreslayers', 'idk', 'ko', 'lrl', 'seraphon', 'sylvaneth',
    'boc', 'bok', 'hos', 'dot', 'mon', 'skaven', 'std',
    'fec', 'nh', 'obr', 'sbgl',
    'bonesplitterz', 'gg', 'ironjawz', 'kruleboyz', 'om', 'sob'
)

$i = 0
$total = $factions.Count

foreach ($id in $factions) {
    $i++
    Write-Output "===================="
    Write-Output "[$i/$total] $id"

    $start = Get-Date
    try {
        npx tsx scripts/fetch-unit-images-warhammer.ts --faction $id 2>&1 | ForEach-Object { Write-Output $_ }
        $code = $LASTEXITCODE
    } catch {
        $code = -1
        Write-Output "EXCEPTION: $_"
    }
    $elapsed = [int]((Get-Date) - $start).TotalSeconds
    $status = if ($code -eq 0) { 'OK' } else { "FAIL (exit=$code)" }
    Write-Output "[$id] Result: $status in ${elapsed}s"
}
