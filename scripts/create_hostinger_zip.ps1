<#
.SYNOPSIS
  Creates a clean hostinger-deploy.zip ready for Hostinger Managed Node.js upload.
  Excludes node_modules, .next, .git, .env, .local_db.json, server.js, and Windows package-lock.json
  so Hostinger Linux installs fresh Linux-native binaries during npm install.
  Uses POSIX forward-slash ZIP paths for 100% Linux extraction compatibility.
#>

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$RootDir = Split-Path -Parent $PSScriptRoot
$StageDir = Join-Path $RootDir 'hostinger-stage'
$ZipPath = Join-Path $RootDir 'hostinger-deploy.zip'

Write-Host "Preparing clean Hostinger Node.js deployment package from: $RootDir"

if (Test-Path $StageDir) {
  Remove-Item -Path $StageDir -Recurse -Force
}
if (Test-Path $ZipPath) {
  Remove-Item -Path $ZipPath -Force
}

New-Item -ItemType Directory -Path $StageDir | Out-Null

# Required source directories
$Dirs = @('src', 'public', 'prisma')
foreach ($dir in $Dirs) {
  $srcPath = Join-Path $RootDir $dir
  if (Test-Path $srcPath) {
    Copy-Item -Path $srcPath -Destination (Join-Path $StageDir $dir) -Recurse -Force
  }
}

# Required config files (intentionally excludes package-lock.json, .env, .local_db.json, server.js)
$Files = @(
  'package.json',
  'next.config.mjs',
  'tsconfig.json',
  'postcss.config.mjs',
  'prisma.config.ts',
  'eslint.config.mjs'
)
foreach ($file in $Files) {
  $srcFile = Join-Path $RootDir $file
  if (Test-Path $srcFile) {
    Copy-Item -Path $srcFile -Destination (Join-Path $StageDir $file) -Force
  }
}

# Build Linux-compatible ZIP with forward-slash paths
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$zip = [System.IO.Compression.ZipFile]::Open($ZipPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  $stageFull = (Resolve-Path $StageDir).Path.TrimEnd('\', '/')
  $allFiles = Get-ChildItem -Path $stageFull -Recurse -File
  foreach ($f in $allFiles) {
    $relPath = $f.FullName.Substring($stageFull.Length + 1).Replace('\', '/')
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
      $zip,
      $f.FullName,
      $relPath,
      [System.IO.Compression.CompressionLevel]::Optimal
    ) | Out-Null
  }
} finally {
  $zip.Dispose()
}

# Clean up staging folder
Remove-Item -Path $StageDir -Recurse -Force

$zipSizeMb = [Math]::Round((Get-Item $ZipPath).Length / 1MB, 2)
Write-Host "Created $ZipPath ($zipSizeMb MB) successfully!"
