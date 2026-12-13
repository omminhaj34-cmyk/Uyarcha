param(
    [Parameter(Mandatory)]
    [ValidateSet('20261212000006', '20261213000000', '20261213000001')]
    [string] $InstalledVersion,

    [Parameter(Mandatory)]
    [string] $OutputPath
)

$ErrorActionPreference = 'Stop'
$migrationDirectory = Join-Path $PSScriptRoot '..\migrations'
$releaseFiles = @(
    '20261213000000_notes_optional_metadata.sql'
    '20261213000001_notes_slug_safety.sql'
    '20261213000002_notes_publication_validation.sql'
)

$inspection = (Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $PSScriptRoot 'inspect_notes_publication_release.sql')).Trim().TrimEnd(';')
$preflight = @'
do $$
declare
  detected_version text;
begin
  select installed_version into detected_version from (
__NOTES_INSPECTION__
  ) state;
  if detected_version is distinct from '__INSTALLED_VERSION__' then
    raise exception 'The Notes schema changed since preflight. Inspect it again before applying this release.';
  end if;
end;
$$;
'@
$preflight = $preflight.Replace('__NOTES_INSPECTION__', $inspection).Replace('__INSTALLED_VERSION__', $InstalledVersion)

$statements = foreach ($file in $releaseFiles) {
    if ($file.Substring(0, 14) -le $InstalledVersion) { continue }
    $sql = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $migrationDirectory $file)
    $match = [regex]::Match($sql, '(?is)\A\s*begin;\s*(?<body>.*?)\s*commit;\s*\z')
    if (-not $match.Success) { throw "Expected one outer transaction in $file." }
    Write-Host "Included $file"
    "-- $file`n$($match.Groups['body'].Value)"
}

$bundle = (@('begin;', $preflight) + $statements + @('commit;')) -join "`n`n"
$target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputPath)
[IO.File]::WriteAllText($target, $bundle + "`n", [Text.UTF8Encoding]::new($false))
Write-Host "Prepared $target"
