# Use a fresh non-exportable key on the disposable runner. Never install it as a trusted root.
$ErrorActionPreference = 'Stop'
$exe = (Resolve-Path "$PSScriptRoot/../build/windows/ZukiBox.exe").Path
$tool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\signtool.exe" |
    Sort-Object { [version]$_.Directory.Parent.Name } -Descending | Select-Object -First 1
if (!$tool) { throw 'Windows SDK SignTool not found.' }
$cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=ZukiBox (self-signed)' `
    -CertStoreLocation Cert:\CurrentUser\My -KeyExportPolicy NonExportable -KeyLength 3072 `
    -HashAlgorithm SHA256 -NotAfter (Get-Date).AddYears(1)
try {
    & $tool.FullName sign /fd SHA256 /s My /sha1 $cert.Thumbprint /d ZukiBox $exe
    if ($LASTEXITCODE) { throw 'Authenticode signing failed.' }
    $signature = Get-AuthenticodeSignature -LiteralPath $exe
    if ($signature.SignerCertificate.Thumbprint -ne $cert.Thumbprint -or
        $signature.Status -in 'HashMismatch','NotSigned','NotSupportedFileFormat') {
        throw "Unexpected Windows signature ($($signature.Status))."
    }
    Write-Host "Self-signed Authenticode certificate $($cert.Thumbprint)"
} finally {
    Remove-Item -LiteralPath "Cert:\CurrentUser\My\$($cert.Thumbprint)" -DeleteKey
}
