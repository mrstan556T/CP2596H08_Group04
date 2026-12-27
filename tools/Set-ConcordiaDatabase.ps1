param(
    [string]$Asadmin = 'asadmin.bat',
    [ValidateRange(1,65535)][int]$AdminPort = 4848,
    [switch]$SkipPing
)
$ErrorActionPreference = 'Stop'
$file = Join-Path $PSScriptRoot '..\config\database.local.properties'
if (!(Test-Path -LiteralPath $file)) {
    throw 'Copy config/database.example.properties to config/database.local.properties first.'
}
$values = @{}
foreach ($line in [IO.File]::ReadAllLines($file)) {
    if ($line -match '^\s*(#.*)?$') { continue }
    if ($line -cnotmatch '^(DB_SERVER|DB_PORT|DB_NAME|DB_USER|AS_ADMIN_ALIASPASSWORD)=(.*)$') {
        throw 'Invalid property. Use the example file format.'
    }
    if ($values.ContainsKey($Matches[1])) { throw 'Duplicate property.' }
    $values[$Matches[1]] = $Matches[2]
}
if (!$values.DB_USER -or [string]::IsNullOrWhiteSpace($values.AS_ADMIN_ALIASPASSWORD)) {
    throw 'Fill in DB_USER and AS_ADMIN_ALIASPASSWORD in config/database.local.properties.'
}
if (!$env:JAVA_HOME) { throw 'Set JAVA_HOME to the JDK used by GlassFish.' }
$trustStore = Join-Path $env:JAVA_HOME 'lib\security\cacerts'
if (!(Test-Path -LiteralPath $trustStore -PathType Leaf)) {
    throw 'The JDK CA certificate store could not be found under JAVA_HOME.'
}
if ($values.DB_SERVER -notmatch '^[a-z0-9-]+\.database\.windows\.net$' -or
    $values.DB_PORT -ne '1433' -or $values.DB_NAME -notmatch '^[a-z0-9_.-]+$' -or
    $values.DB_USER -notmatch '^[a-z0-9_.@-]+$') {
    throw 'Expected Azure SQL host, port 1433 and simple SQL database and login names.'
}

function Invoke-ConcordiaAdmin {
    $output = & $Asadmin --host 127.0.0.1 --port $AdminPort --interactive=false @args
    if ($LASTEXITCODE -ne 0) { throw "GlassFish failed. Check the domain and server log." }
    return $output
}

$pool = 'ConcordiaPool'
$resource = 'jdbc/ConcordiaDB'
$aliasName = 'concordia-db'
$aliases = @(Invoke-ConcordiaAdmin list-password-aliases)
$resources = @(Invoke-ConcordiaAdmin list-jdbc-resources)
$pools = @(Invoke-ConcordiaAdmin list-jdbc-connection-pools)
if ($resources -contains $resource) {
    $binding = Invoke-ConcordiaAdmin get "resources.jdbc-resource.$resource.pool-name"
    if ($binding -notcontains "resources.jdbc-resource.$resource.pool-name=$pool") {
        throw 'Existing JNDI binding differs. Use a separate development domain.'
    }
}
$properties = [ordered]@{
    serverName = $values.DB_SERVER
    portNumber = $values.DB_PORT
    databaseName = $values.DB_NAME
    user = $values.DB_USER
    encrypt = 'true'
    trustServerCertificate = 'false'
    loginTimeout = '60'
}
if ($pools -contains $pool) {
    foreach ($key in $properties.Keys) {
        $name = "resources.jdbc-connection-pool.$pool.property.$key"
        if ((Invoke-ConcordiaAdmin get $name) -cnotcontains "$name=$($properties[$key])") {
            throw "Existing pool differs at $key. Review the pool before changing credentials."
        }
    }
}
# asadmin reads the password itself. Only the alias goes into the JDBC pool.
$action = if ($aliases -contains $aliasName) { 'update-password-alias' } else { 'create-password-alias' }
Invoke-ConcordiaAdmin --passwordfile $file $action $aliasName | Out-Null
if ($pools -notcontains $pool) {
    $pairs = foreach ($key in $properties.Keys) { "$key=$($properties[$key])" }
    $spec = ($pairs -join ':') + ':password=${ALIAS\=concordia-db}'
    Invoke-ConcordiaAdmin create-jdbc-connection-pool --restype javax.sql.DataSource `
        --datasourceclassname com.microsoft.sqlserver.jdbc.SQLServerDataSource `
        --steadypoolsize 0 --maxpoolsize 8 --property $spec $pool
}
# A new domain may have no public CA roots. Configure only this JDBC pool.
$storeKey = "resources.jdbc-connection-pool.$pool.property.trustStore"
$storePath = $trustStore.Replace('\','/')
Invoke-ConcordiaAdmin set "$storeKey=$storePath" | Out-Null
Invoke-ConcordiaAdmin set "resources.jdbc-connection-pool.$pool.connection-validation-method=auto-commit" | Out-Null
Invoke-ConcordiaAdmin set "resources.jdbc-connection-pool.$pool.is-connection-validation-required=true" `
    "resources.jdbc-connection-pool.$pool.fail-all-connections=true" `
    "resources.jdbc-connection-pool.$pool.validate-atmost-once-period-in-seconds=30" | Out-Null
if ($resources -notcontains $resource) {
    Invoke-ConcordiaAdmin create-jdbc-resource --connectionpoolid $pool $resource
}
if (!$SkipPing) {
    Invoke-ConcordiaAdmin ping-connection-pool $pool
}
