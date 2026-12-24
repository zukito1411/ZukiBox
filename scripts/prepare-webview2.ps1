# Pin the x64 Fixed Version download from https://developer.microsoft.com/microsoft-edge/webview2/
# When updating the runtime, replace both the Microsoft URL and the cabinet digest.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$url = 'https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/bedba21e-005c-4139-81c2-3d01146d4940/Microsoft.WebView2.FixedVersionRuntime.159.0.4402.78.x64.cab'
$sha256 = 'd54077f554cd2c9091184320396a4264dc21507c21c5985b487287ab9840682a'
$build = Join-Path $PSScriptRoot '../build'
$runtime = Join-Path $build 'WebView2'
$temp = Join-Path $build ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $temp -Force | Out-Null
try {
    $cab = Join-Path $temp 'runtime.cab'
    Invoke-WebRequest -Uri $url -OutFile $cab -MaximumRetryCount 3
    if ((Get-FileHash $cab -Algorithm SHA256).Hash -ne $sha256) { throw 'Unexpected WebView2 download.' }
    & expand.exe $cab '-F:*' $temp | Out-Null
    if ($LASTEXITCODE) { throw 'WebView2 extraction failed.' }
    $folder = Join-Path $temp ([IO.Path]::GetFileNameWithoutExtension($url))
    $signature = Get-AuthenticodeSignature (Join-Path $folder 'msedgewebview2.exe')
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'CN=Microsoft Corporation,') {
        throw 'WebView2 failed Microsoft signature verification.'
    }
    if (Test-Path $runtime) { Remove-Item -LiteralPath $runtime -Recurse -Force }
    Move-Item -LiteralPath $folder -Destination $runtime
} finally {
    Remove-Item -LiteralPath $temp -Recurse -Force
}
