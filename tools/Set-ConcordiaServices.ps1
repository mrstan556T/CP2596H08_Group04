param(
    [string]$DomainPath = "$env:TEMP\pearlQA\gf\concordia",
    [string]$ServicesFile = "$PSScriptRoot\..\config\services.local.properties"
)
$ErrorActionPreference = 'Stop'
$directory = Join-Path $DomainPath 'config'
if (!(Test-Path -LiteralPath (Join-Path $directory 'domain.xml') -PathType Leaf)) {
    throw 'Supply the GlassFish domain folder with -DomainPath.'
}
$source = Get-Item -LiteralPath $ServicesFile
if ($source.PSIsContainer) {throw 'Specify a properties file.'}
[IO.File]::WriteAllText((Join-Path $directory 'concordia-services.path'), $source.FullName)
Write-Output 'Service configuration path saved. Credentials were not copied.'
