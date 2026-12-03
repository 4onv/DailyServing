$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath (Join-Path $PSScriptRoot '..')
try {
    node scripts/build-extension.mjs
    if ($LASTEXITCODE) { throw 'Extension build failed.' }
    & (Join-Path $PSScriptRoot 'build-android.ps1')
    Compress-Archive -Path 'releases/chrome/*' -DestinationPath 'releases/DailyServing-Chrome.zip' -Force

    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $sha = [Security.Cryptography.SHA256]::Create()
    $apk = [IO.Compression.ZipFile]::OpenRead((Resolve-Path 'releases/DailyServing-debug.apk'))
    $zip = [IO.Compression.ZipFile]::OpenRead((Resolve-Path 'releases/DailyServing-Chrome.zip'))
    $www = (Resolve-Path 'www').Path
    function Read-AssetHash([string]$path) {
        $fileStream = [IO.File]::OpenRead($path)
        try { return [BitConverter]::ToString($sha.ComputeHash($fileStream)).Replace('-', '') }
        finally { $fileStream.Dispose() }
    }
    try {
        foreach ($source in Get-ChildItem -LiteralPath $www -File -Recurse) {
            $rel = $source.FullName.Substring($www.Length + 1).Replace('\', '/')
            $sourceHash = Read-AssetHash $source.FullName
            $unpackedHash = Read-AssetHash (Join-Path (Resolve-Path 'releases/chrome').Path $rel)
            if ($sourceHash -ne $unpackedHash) { throw "Unpacked extension is stale: $rel" }
            foreach ($check in @(@($apk, "assets/$rel"), @($zip, $rel))) {
                $entry = $check[0].GetEntry($check[1])
                if (!$entry) { throw "Missing release asset: $rel" }
                $stream = $entry.Open()
                try { $entryHash = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
                finally { $stream.Dispose() }
                if ($entryHash -ne $sourceHash) { throw "Archived asset is stale: $rel" }
            }
        }
        Write-Host 'Every shared app file matches the Android APK, zipped extension and unpacked extension.'
    } finally { $apk.Dispose(); $zip.Dispose(); $sha.Dispose() }
} finally { Pop-Location }
