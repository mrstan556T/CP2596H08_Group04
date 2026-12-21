param(
    [ValidateSet('start','stop')][string]$Action = 'start',
    [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot)
$domains = Join-Path $env:LOCALAPPDATA 'Concordia\domains'
$domain = Join-Path $domains 'concordia'
$port = 18348
$url = 'http://127.0.0.1:18380/concordia/'

function Find-LocalTool($name, $paths) {
    foreach ($file in $paths) {
        if ($file -and (Test-Path -LiteralPath $file -PathType Leaf)) {return (Get-Item -LiteralPath $file).FullName}
    }
    $cmd = Get-Command $name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($cmd) {return $cmd.Source}
    throw "Missing $name. See README.md for installation instructions."
}

function Invoke-LocalAdmin {
    if ($args[0] -in 'stop-domain','create-domain') {
        & $gf --interactive=false @args
    } else {
        & $gf --host 127.0.0.1 --port $port --interactive=false @args
    }
    if ($LASTEXITCODE) {throw "GlassFish command failed. See $domain\logs\server.log"}
}

function Test-DomainListener([int]$listenerPort) {
    $pidFile = Join-Path $domain 'config\pid'
    $listeners = @(Get-NetTCPConnection -State Listen -LocalPort $listenerPort -ErrorAction SilentlyContinue)
    if (!$listeners.Count) {return $false}
    if (!(Test-Path -LiteralPath $pidFile) -or
        $listeners.OwningProcess -notcontains [int](Get-Content -LiteralPath $pidFile -First 1)) {
        throw "Port $listenerPort belongs to another server. Stop it before starting Concordia."
    }
    return $true
}

try {
    if ($Action -eq 'start') {
        foreach ($file in 'database','services') {
            $local = "config\$file.local.properties"
            if (!(Test-Path -LiteralPath $local)) {
                [IO.File]::Copy((Resolve-Path "config\$file.example.properties").Path, (Join-Path $PWD $local))
                Write-Host "Created $local from the example."
            }
        }
        $db = Get-Item -LiteralPath config\database.local.properties
        foreach ($key in 'DB_USER','AS_ADMIN_ALIASPASSWORD') {
            if (!(Select-String -LiteralPath $db.FullName -Pattern "^$key=\s*\S" -Quiet)) {
                throw 'Fill in DB_USER and AS_ADMIN_ALIASPASSWORD in config\database.local.properties, then run again. Never commit local credentials.'
            }
        }
    }
    $jdks = @(Get-ChildItem "$env:ProgramFiles\Java\jdk-21*" -Directory -ErrorAction SilentlyContinue |
              Sort-Object Name -Descending | ForEach-Object {Join-Path $_.FullName 'bin\javac.exe'})
    $javac = Find-LocalTool 'javac.exe' (@("$env:JAVA_HOME\bin\javac.exe") + $jdks)
    $env:JAVA_HOME = Split-Path (Split-Path $javac)
    if ((& $javac -version) -notmatch '^javac 21(\.|$)') {throw 'Set JAVA_HOME to a JDK 21 installation.'}
    $env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
    $gf = Find-LocalTool 'asadmin.bat' @("$env:GLASSFISH_HOME\bin\asadmin.bat",
        "$env:GLASSFISH_HOME\glassfish\bin\asadmin.bat",'C:\glassfish8\glassfish\bin\asadmin.bat')
    if ($Action -eq 'stop') {
        if (Test-DomainListener $port) {Invoke-LocalAdmin stop-domain --domaindir $domains concordia}
        else {Write-Host 'Concordia is already stopped.'}
        exit 0
    }
    $mvn = Find-LocalTool 'mvn.cmd' @("$env:MAVEN_HOME\bin\mvn.cmd","$env:ProgramFiles\Apache NetBeans\java\maven\bin\mvn.cmd")
    $running = Test-DomainListener $port
    $null = Test-DomainListener 18380
    Write-Host 'Building Concordia...'
    & $mvn -B -ntp clean package
    if ($LASTEXITCODE) {throw 'Maven build failed.'}
    if (!(Test-Path -LiteralPath "$domain\config\domain.xml")) {
        New-Item -Path $domains -ItemType Directory -Force | Out-Null
        Invoke-LocalAdmin create-domain --domaindir $domains --portbase 18300 --nopassword=true concordia
    }
    $gfLib = Join-Path (Split-Path (Split-Path $gf)) 'lib'
    if (!(Get-ChildItem -LiteralPath $gfLib,"$domain\lib" -Filter 'mssql-jdbc-*.jar' -File)) {
        & $mvn -B -ntp org.apache.maven.plugins:maven-dependency-plugin:3.7.0:copy '-Dartifact=com.microsoft.sqlserver:mssql-jdbc:13.4.0.jre11' "-DoutputDirectory=$domain\lib"
        if ($LASTEXITCODE) {throw 'Could not install the SQL Server driver.'}
        if ($running) {Invoke-LocalAdmin stop-domain --domaindir $domains concordia; $running = $false}
    }
    & "$PSScriptRoot\Set-ConcordiaServices.ps1" -DomainPath $domain
    $stamp = "$domain\config\concordia-db.setup"
    $setup = "$PSScriptRoot\Set-ConcordiaDatabase.ps1"
    $source = "$($db.FullName)|$($db.LastWriteTimeUtc.Ticks)|$env:JAVA_HOME|$((Get-Item $setup).LastWriteTimeUtc.Ticks)"
    $configure = !(Test-Path -LiteralPath $stamp) -or ([IO.File]::ReadAllText($stamp) -cne $source)
    if ($configure -and $running) {Invoke-LocalAdmin stop-domain --domaindir $domains concordia; $running = $false}
    if (!$running) {
        Write-Host 'Starting the Concordia domain...'
        # Wait for asadmin, leaving the server independent of the terminal.
        $launch = Start-Process -FilePath $gf -WindowStyle Hidden -PassThru -ArgumentList @(
            '--interactive=false','start-domain','--domaindir',('"' + $domains + '"'),'concordia')
        $launch.WaitForExit()
        if ($launch.ExitCode) {throw "GlassFish startup failed. See $domain\logs\server.log"}
    }
    if (!(Test-DomainListener $port) -or !(Test-DomainListener 18380)) {throw 'Concordia listeners are unavailable.'}
    if ($configure) {
        Write-Host 'Configuring the local JDBC pool...'
        & $setup -Asadmin $gf -AdminPort $port -SkipPing
        [IO.File]::WriteAllText($stamp,$source)
    }
    & $gf --host 127.0.0.1 --port $port --interactive=false ping-connection-pool ConcordiaPool *> $null
    if ($LASTEXITCODE) {throw 'Azure SQL unavailable. Check database.local.properties and the Azure firewall. If serverless SQL is waking up, retry shortly.'}
    Invoke-LocalAdmin deploy --force=true --name Concordia .\Concordia-ear\target\Concordia-ear.ear
    $health = Invoke-RestMethod -Uri ($url + 'api/health') -TimeoutSec 20
    if ($health.status -ne 'UP') {throw 'The deployed application is not ready.'}
    Write-Host "Concordia is ready at $url"
    if (!$NoBrowser) {Start-Process $url}
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
