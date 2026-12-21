# Run from project root after mvn clean package. Local SQL Server, Windows authentication.
param(
    [Parameter(Mandatory)][string]$GlassfishHome,
    [Parameter(Mandatory)][string]$JdbcJar,
    [Parameter(Mandatory)][string]$NativeAuthDirectory,
    [Parameter(Mandatory)][string]$AzuriteBlobScript
)
$ErrorActionPreference = 'Stop'
$classes = Join-Path ([IO.Path]::GetTempPath()) ("concordia-tests-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $classes | Out-Null
$modules = Join-Path $GlassfishHome 'modules'
$cp = @('Concordia-ejb\target\classes',$classes,$JdbcJar)
foreach($module in 'jakarta.ejb-api','jakarta.json-api','parsson','jakarta.mail-api','angus-mail','jakarta.activation-api'){
    $cp += Join-Path $modules ($module + '.jar')
}
$cp = $cp -join ';'
& javac -proc:none -cp $cp -d $classes tests/backend/Integration.java tests/backend/BlobRoundTrip.java
if ($LASTEXITCODE) {throw 'Compilation failed.'}
& java "-Djava.library.path=$NativeAuthDirectory" -cp $cp com.concordia.ejb.Integration
if ($LASTEXITCODE) {throw 'Isolated database checks failed.'}
& python tests/backend/blob_roundtrip.py $cp $AzuriteBlobScript
if ($LASTEXITCODE) {throw 'Isolated storage check failed.'}
