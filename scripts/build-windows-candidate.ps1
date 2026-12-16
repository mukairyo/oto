# Only for a disposable GitHub-hosted CI runner. Never use these keys for a
# distributed build. The generated PFX and Ed25519 PEM stay outside the repo,
# are not uploaded or printed, and are deleted even if packaging fails.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:GITHUB_REF -ne 'refs/heads/foundation/1.9.22-engine') {
    throw 'This candidate-only signing script requires the isolated Foundation CI job'
}
if ($env:WIN_CSC_LINK -or $env:CSC_LINK -or $env:ELECTRON_BUILDER_UPDATE_SIGN_KEY -or $env:ELECTRON_BUILDER_UPDATE_SIGN_KEY_FILE) {
    throw 'Refusing to use existing signing credentials for a candidate test'
}
$work = Join-Path $env:RUNNER_TEMP ('oto-candidate-' + [Guid]::NewGuid().ToString('N'))
$cert = $null
New-Item -ItemType Directory -Path $work | Out-Null
try {
    # A per-job certificate, not a trusted production publisher. Do not add
    # the certificate to Trusted Root or Trusted Publishers.
    $cert = New-SelfSignedCertificate -Type CodeSigningCert -Subject 'CN=Oto CI Candidate Test Only' -CertStoreLocation 'Cert:\CurrentUser\My' -KeyAlgorithm RSA -KeyLength 3072 -HashAlgorithm SHA256 -KeyExportPolicy Exportable -NotAfter (Get-Date).AddDays(2)
    $password = [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
    Write-Output "::add-mask::$password"
    $pfx = Join-Path $work 'candidate.pfx'
    Export-PfxCertificate -Cert $cert -FilePath $pfx -Password (ConvertTo-SecureString -String $password -AsPlainText -Force) -ChainOption EndEntityCertOnly | Out-Null
    $key = Join-Path $work 'manifest.pem'
    & node -e "const fs=require('node:fs'), {privateKey}=require('node:crypto').generateKeyPairSync('ed25519'); fs.writeFileSync(process.argv[1],privateKey.export({type:'pkcs8',format:'pem'}),{mode:0o600});" $key
    if ($LASTEXITCODE -ne 0) { throw 'Could not generate disposable manifest key' }
    $env:WIN_CSC_LINK = $pfx
    $env:WIN_CSC_KEY_PASSWORD = $password
    $env:ELECTRON_BUILDER_UPDATE_SIGN_KEY_FILE = $key
    $electronDist = & node -p "require('path').dirname(require('electron'))"
    if ($LASTEXITCODE -ne 0) { throw 'Electron distribution not found' }
    for ($attempt=1; $attempt -le 3; $attempt++) {
        & npx electron-builder --win nsis --x64 --publish never "-c.electronDist=$electronDist"
        if ($LASTEXITCODE -eq 0) { break }
        if ($attempt -eq 3) { throw 'Candidate installer build failed' }
        if (Test-Path dist) { Remove-Item dist -Recurse -Force }
        Start-Sleep -Seconds 30
    }
    $installer = Join-Path 'dist' "Oto-Setup-$($env:OTO_VERSION).exe"
    foreach ($file in @($installer, 'dist/win-unpacked/Oto.exe')) {
        $signature = Get-AuthenticodeSignature -FilePath $file
        if (-not $signature.SignerCertificate -or $signature.SignerCertificate.Thumbprint -ne $cert.Thumbprint) { throw "Unexpected or absent CI signer: $file" }
        # The certificate is intentionally not trusted by the OS. A hash
        # mismatch or any unexpected verification error is still a failure.
        # Windows can map CERT_E_UNTRUSTEDROOT (0x800B0109) to
        # UnknownError. Accept only that specific diagnostic, not arbitrary
        # UnknownError results. HashMismatch and NotSigned remain failures.
        $untrustedRoot = $signature.Status -eq 'UnknownError' -and $signature.StatusMessage -match 'root certificate which is not trusted'
        if ($signature.Status -notin @('Valid','NotTrusted') -and -not $untrustedRoot) {
            throw "Unexpected Authenticode status $($signature.Status) ($($signature.StatusMessage)): $file"
        }
        # Check the disposable self-signed leaf independently. Permit only
        # its untrusted root, not expiry, invalid usage or a different chain.
        # This is local to this chain object, not the Windows trust store.
        $chain = [System.Security.Cryptography.X509Certificates.X509Chain]::new()
        try {
            $chain.ChainPolicy.RevocationMode = 'NoCheck' # ephemeral self-signed CI certificate
            $chain.ChainPolicy.VerificationFlags = 'AllowUnknownCertificateAuthority'
            $chain.ChainPolicy.DisableCertificateDownloads = $true
            $null = $chain.ChainPolicy.ApplicationPolicy.Add([System.Security.Cryptography.Oid]::new('1.3.6.1.5.5.7.3.3'))
            if (-not $chain.Build($signature.SignerCertificate) -or $chain.ChainElements.Count -ne 1 -or $chain.ChainElements[0].Certificate.Thumbprint -ne $cert.Thumbprint) {
                throw "Disposable signer chain check failed: $file"
            }
            $unexpected = @($chain.ChainStatus | Where-Object { $_.Status -notin @('NoError','UntrustedRoot') })
            if ($unexpected.Count -ne 0) { throw "Unexpected disposable signer chain status: $($unexpected.Status): $file" }
        } finally {
            $chain.Dispose()
        }
        Write-Output "Candidate signature present with expected disposable signer: $file ($($signature.Status))"
    }
    $config = Get-Content 'dist/win-unpacked/resources/app-update.yml' -Raw
    if ($config -notmatch 'publisherName:' -or $config -notmatch 'Oto CI Candidate Test Only') { throw 'Candidate updater publisher name is missing' }
    Write-Output 'Disposable candidate signer and updater publisher verified; no production trust asserted.'
} finally {
    Remove-Item Env:WIN_CSC_LINK,Env:WIN_CSC_KEY_PASSWORD,Env:ELECTRON_BUILDER_UPDATE_SIGN_KEY_FILE -ErrorAction SilentlyContinue
    if ($cert) { Remove-Item "Cert:\CurrentUser\My\$($cert.Thumbprint)" -DeleteKey -ErrorAction SilentlyContinue }
    Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
}
