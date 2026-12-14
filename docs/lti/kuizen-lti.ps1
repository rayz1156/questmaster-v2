[CmdletBinding()]
param(
    [ValidateSet('Mula','Henti','SetSemula','Benih','Semak','Kunci')]
    [string]$Tindakan = 'Mula',
    [ValidateSet('Semua','Moodle','Supabase')]
    [string]$Komponen = 'Semua',
    [string]$Skema = 'C:\Users\Hariz\hermes-briefs\kuizen\skema-production.sql',
    [string[]]$MigrasiLti = @(),
    [switch]$SahkanSetSemula
)

$ErrorActionPreference = 'Stop'
$ruang = Join-Path $env:LOCALAPPDATA 'Kuizen-LTI-I1'
$sb = Join-Path $ruang 'sb'
$konfigSb = Join-Path $sb 'supabase-ujian.vars'
$bekasDb = 'kuizen-lti-i1-supabase-db-1'
$utf8 = New-Object System.Text.UTF8Encoding($false)

if ($Tindakan -eq 'Kunci') {
    $folderKunci = Join-Path $ruang 'kunci'
    & node (Join-Path $PSScriptRoot 'jana-rsa-ujian.cjs') $folderKunci
    if ($LASTEXITCODE -ne 0) { throw 'Penjanaan pasangan RSA gagal.' }
    Write-Output "Pasangan RSA ujian tersedia di $folderKunci"
    return
}

if ($Tindakan -eq 'SetSemula' -and -not $SahkanSetSemula) {
    throw 'Nyatakan -SahkanSetSemula untuk memadam jilid Docker ujian KZ-LTI-I1.'
}
$binDocker = Join-Path $env:LOCALAPPDATA 'Programs/DockerDesktop/resources/bin'
if (Test-Path -LiteralPath (Join-Path $binDocker 'docker.exe')) {
    $env:Path = "$binDocker;$env:Path"
}
$docker = (Get-Command docker.exe).Source
$hosDocker = & $docker context inspect desktop-linux --format '{{.Endpoints.docker.Host}}'
if ($LASTEXITCODE -ne 0 -or $hosDocker -ne 'npipe:////./pipe/dockerDesktopLinuxEngine') {
    throw 'Konteks Docker Desktop Linux setempat diperlukan.'
}
$env:DOCKER_HOST = $hosDocker
$env:DOCKER_CONTEXT = 'desktop-linux'
$compose = @('compose','--env-file','NUL','-f',(Join-Path $PSScriptRoot 'docker-compose.moodle.yml'))
$composeSb = @('compose','--env-file',$konfigSb,'-f',(Join-Path $PSScriptRoot 'docker-compose.supabase.yml'))
$gunaMoodle = $Komponen -ne 'Supabase'
$gunaSb = $Komponen -ne 'Moodle'

function Docker {
    & $docker --context desktop-linux @args
    if ($LASTEXITCODE -ne 0) { throw "Docker gagal dengan kod $LASTEXITCODE." }
}

function Psql {
    Docker exec $bekasDb psql -X -U supabase_admin -d postgres -v ON_ERROR_STOP=1 @args
}

function Salin-Sql([string]$Fail, [switch]$Transaksi) {
    Docker cp $Fail ($bekasDb + ':/tmp/kz-lti-i1.sql')
    try {
        $opsyen = @()
        if ($Transaksi) { $opsyen += '--single-transaction' }
        Psql @opsyen -f /tmp/kz-lti-i1.sql
    }
    finally { Docker exec $bekasDb rm -f /tmp/kz-lti-i1.sql }
}

function Mula-Moodle {
    Docker @compose up -d --wait
    $bekasWeb = 'kuizen-lti-i1-moodle-web-1'
    $sumber = Docker @compose exec -T web sh -c 'if test -f /var/www/html/version.php; then echo ada; fi'
    if ($sumber -ne 'ada') {
        New-Item -ItemType Directory -Force $ruang | Out-Null
        $arkib = Join-Path $ruang 'moodle-v4.5.17.tar.gz'
        if (-not (Test-Path -LiteralPath $arkib)) {
            $url = 'https://codeload.github.com/moodle/moodle/tar.gz/9bf85a81cca25af2547355ad8950c40118567833'
            Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $arkib
        }
        if ((Get-FileHash -LiteralPath $arkib -Algorithm SHA256).Hash -ne
            '93585A9366D0D4BA731F3AD76AA84070F8C4278EC76059E25EA812ECD7CF34F6') {
            throw 'SHA-256 arkib Moodle 4.5.17 tidak sepadan.'
        }
        Docker cp $arkib ($bekasWeb + ':/tmp/moodle-ujian.tar.gz')
        try {
            Docker @compose exec -T -u root web tar -xzf /tmp/moodle-ujian.tar.gz --strip-components=1 -C /var/www/html
        }
        finally { Docker @compose exec -T -u root web rm -f /tmp/moodle-ujian.tar.gz }
    }
    Docker cp (Join-Path $PSScriptRoot 'config-moodle.ujian.php') ($bekasWeb + ':/var/www/html/config.php')
    Docker @compose exec -T -u root web chown www-data:www-data /var/www/moodledata
    $sedia = Docker @compose exec -T db psql -X -U moodle -d moodle -Atc "SELECT to_regclass('public.mdl_user') IS NOT NULL"
    if ($sedia -ne 't') {
        $install = @('--agree-license','--fullname=Kuizen LTI ujian','--shortname=Kuizen I1',
                    '--adminuser=admin','--adminpass=Kuizen-Ujian-2026!','--adminemail=admin@kuizen.invalid')
        Docker @compose exec -T -u www-data web php admin/cli/install_database.php @install
    }
    Docker @compose exec -T -u www-data web php /opt/kuizen/moodle-ujian.php
}

function Mula-Supabase {
    $asal = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $Skema).Path)
    $luarFungsi = [regex]::Replace($asal, '(?s)(\$[a-zA-Z_0-9]*\$).*?\1', '')
    if ($asal -notmatch '(?m)^-- PostgreSQL database dump\s*$' -or
        $luarFungsi -match '(?im)^[\t ]*(COPY\s+[^;]+FROM\s+stdin|INSERT\s+INTO|SELECT\s+pg_catalog\.setval|\\connect\b)') {
        throw 'Fail mesti mengandungi dump pg_dump skema sahaja.'
    }
    $jadual = @([regex]::Matches($asal, '(?m)^CREATE TABLE public\.(qm_\w+)\s*\(') |
        ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique)
    if ($jadual.Count -eq 0) { throw 'Tiada jadual qm_* dalam skema.' }
    New-Item -ItemType Directory -Force $sb | Out-Null
    & node (Join-Path $PSScriptRoot 'jana-konfig-supabase.cjs') $konfigSb
    if ($LASTEXITCODE -ne 0) { throw 'Penjanaan konfigurasi Supabase gagal.' }
    Docker @composeSb up -d --wait --wait-timeout 240
    foreach ($nama in @($bekasDb, 'kuizen-lti-i1-supabase-gateway-1')) {
        $port = Docker port $nama
        if (-not $port -or @($port | Where-Object { $_ -notmatch ' -> 127\.0\.0\.1:' }).Count) {
            Docker @composeSb down
            throw "Port $nama tidak terhad kepada gelung balik."
        }
    }
    $sedia = Psql -Atc "SELECT to_regclass('kz_lti_i1.migrations') IS NOT NULL"
    $sementara = Join-Path $sb 'skema-setempat.sql'
    try {
        if ($sedia -ne 't') {
            $skemaSetempat = $asal -creplace '(?m)^CREATE SCHEMA public;', 'CREATE SCHEMA IF NOT EXISTS public;'
            $jejak = 'CREATE SCHEMA kz_lti_i1; CREATE TABLE kz_lti_i1.migrations (name text PRIMARY KEY);'
            [IO.File]::WriteAllLines($sementara, @($skemaSetempat, $jejak), $utf8)
            Salin-Sql $sementara -Transaksi | Out-Null
            $bilangan = Psql -Atc "SELECT coalesce(sum((xpath('/row/n/text()',query_to_xml(format('SELECT count(*) AS n FROM %I.%I',schemaname,tablename),false,true,'')))[1]::text::bigint),0) FROM pg_tables WHERE schemaname='public' AND left(tablename,3)='qm_';"
            if ($bilangan -ne '0') { throw "Skema awal ada $bilangan baris qm_*." }
            Write-Output 'Baris qm_* selepas import awal: 0'
        }
        $sebenar = @(Psql -Atc "SELECT tablename FROM pg_tables WHERE schemaname='public' AND left(tablename,3)='qm_' ORDER BY tablename;")
        if (@($jadual | Where-Object { $_ -notin $sebenar }).Count) { throw 'Ada jadual qm_* yang gagal diimport.' }
        Write-Output ("Jadual qm_* sepadan dengan dump: " + $jadual.Count)
        foreach ($fail in ($MigrasiLti | Sort-Object { [IO.Path]::GetFileName($_) })) {
            $nama = [IO.Path]::GetFileName($fail)
            if ($nama -notmatch '^(0077|0083|008[7-9]|009\d|0[1-9]\d\d)_[a-z0-9_]+\.sql$') { throw "Nama migrasi LTI tidak sah: $nama." }
            if ((Psql -Atc "SELECT EXISTS (SELECT FROM kz_lti_i1.migrations WHERE name='$nama');") -eq 't') { continue }
            $sql = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $fail).Path)
            if ($sql -match '(?im)^\s*(BEGIN|COMMIT|ROLLBACK)\s*;' -or $sql -match '(?im)^\s*\\(connect|i|ir)\b') {
                throw "Migrasi $nama mesti boleh dijalankan dalam satu transaksi setempat."
            }
            [IO.File]::WriteAllLines($sementara, @($sql, "INSERT INTO kz_lti_i1.migrations VALUES ('$nama');"), $utf8)
            Salin-Sql $sementara -Transaksi | Out-Null
            Write-Output "Migrasi setempat dimuat: $nama"
        }
        Psql -Atc 'SHOW server_version; NOTIFY pgrst, ''reload schema'';'
    }
    finally {
        if (Test-Path -LiteralPath $sementara) { Remove-Item -LiteralPath $sementara }
    }
}

if ($Tindakan -in @('Henti','SetSemula')) {
    if ($gunaMoodle) {
        $pilihan = @('down')
        if ($Tindakan -eq 'SetSemula') { $pilihan += '--volumes' }
        Docker @compose @pilihan
    }
    if ($gunaSb -and (Test-Path -LiteralPath $konfigSb)) {
        $pilihan = @('down')
        if ($Tindakan -eq 'SetSemula') { $pilihan += '--volumes' }
        Docker @composeSb @pilihan
    }
    if ($Tindakan -eq 'Henti') { return }
}
if ($Tindakan -eq 'Benih') {
    Salin-Sql (Join-Path $PSScriptRoot 'seed-ujian.sql')
    return
}
if ($Tindakan -eq 'Semak') {
    if ($gunaMoodle) {
        foreach ($nama in 'admin','pendidik','peserta1','peserta2') {
            $sesi = New-Object Microsoft.PowerShell.Commands.WebRequestSession
            $url = 'http://localhost:18080/login/index.php'
            $borang = Invoke-WebRequest -UseBasicParsing -Uri $url -WebSession $sesi
            if ($borang.Content -notmatch 'name="logintoken" value="([^"]+)"') { throw 'Token log masuk Moodle tiada.' }
            $body = @{ username=$nama; password='Kuizen-Ujian-2026!'; logintoken=$Matches[1] }
            $null = Invoke-WebRequest -UseBasicParsing -Uri $url -Method Post -Body $body -WebSession $sesi
            $profil = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:18080/user/profile.php' -WebSession $sesi
            if ($profil.Content -notmatch 'id="page-user-profile"') { throw "Log masuk Moodle gagal: $nama." }
            Write-Output "Log masuk Moodle berjaya: $nama"
        }
    }
    if ($gunaSb) {
        Psql -Atc "SELECT 'Kelas ujian: ' || count(*) FROM public.qm_classes WHERE name IN ('Latihan ujian','MC ujian') UNION ALL SELECT 'Kuiz ujian: ' || count(*) FROM public.qm_live_quizzes WHERE title IN ('TEST-T01','TEST-T02') UNION ALL SELECT 'Aktiviti ujian: ' || count(*) FROM public.qm_hunts WHERE title='TEST-PF1';"
    }
    return
}
if ($gunaMoodle) { Mula-Moodle }
if ($gunaSb) { Mula-Supabase }
