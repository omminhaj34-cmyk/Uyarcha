param(
    [string] $OutputPath = (Join-Path ([IO.Path]::GetTempPath()) 'uyarcha-cms-20261212.sql')
)

$ErrorActionPreference = 'Stop'
$migrationDirectory = Join-Path $PSScriptRoot '..\migrations'
$releaseFiles = @(
    '20261212000000_notes_cms_schema.sql'
    '20261212000001_notes_cms_workflows.sql'
    '20261212000002_cms_reporting.sql'
    '20261212000003_notes_discovery.sql'
    '20261212000004_global_search.sql'
    '20261212000005_cms_publication_and_audit.sql'
)

$preflight = @'
do $$
begin
  if to_regprocedure('public.cms_role()') is null or to_regprocedure('public.cms_can_edit()') is null
    or not exists (select 1 from information_schema.columns where table_schema = 'public'
      and table_name = 'profiles' and column_name = 'cms_role') then
    raise exception 'Install and verify the profile authorization migration before the CMS release';
  end if;
  if to_regclass('public.notes') is not null or to_regclass('public.admin_activity_logs') is not null
    or to_regprocedure('public.cms_dashboard()') is not null
    or to_regprocedure('public.global_search(text,text,integer,integer,boolean)') is not null then
    raise exception 'The CMS release expects the verified legacy schema. Inspect existing objects and apply only the pending migrations';
  end if;
end;
$$;
'@

$statements = foreach ($migration in $releaseFiles) {
    $sql = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $migrationDirectory $migration)
    $match = [regex]::Match($sql, '(?is)\A\s*(?:--[^\r\n]*\r?\n\s*)*begin;\s*(?<body>.*?)\s*commit;\s*\z')
    if (-not $match.Success) {
        throw "Expected one outer transaction in $migration."
    }
    Write-Host "Included $migration"
    "-- $migration`n$($match.Groups['body'].Value)"
}

$sqlBundle = (@('begin;', $preflight) + $statements + @("notify pgrst, 'reload schema';", 'commit;')) -join "`n`n"
$target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputPath)
[IO.File]::WriteAllText($target, $sqlBundle + "`n", [Text.UTF8Encoding]::new($false))
Write-Host "Prepared $target"
