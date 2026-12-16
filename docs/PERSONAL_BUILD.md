# Oto 1.9.22 Foundation — personal evaluation build

Source: Foundation commit ecf98407fa451ad2756cbbeda6e3047e7f36142c, with only this separate download workflow and note added. The original source, dependency lock, updater and security settings remain unchanged. The source commit passed 8/8 CI jobs, including 459 Windows and 457 Linux end-to-end checks; the personal workflow repeats validation before uploading.

These are GitHub Actions artifacts, not a GitHub Release, and this public repository's artifacts can be accessed by other eligible GitHub users. No account data or credentials are bundled. Do not redistribute as an officially signed production build.

Windows: extract the entire ZIP to a new folder, close other Oto windows and run Oto/Oto.exe. This is the unpacked application, not an NSIS installer. It does not have a production Authenticode signature or generated update configuration. Windows may show a publisher warning; do not disable OS security protections. Back up your browser data first. Use a disposable separate profile for evaluation, e.g. from PowerShell in the extracted folder: .\Oto\Oto.exe --user-data-dir="$env:LOCALAPPDATA\Oto-Foundation-Test". Keep your existing installed Oto until the production update is ready.

Linux: extract the ZIP, check the hashes and use the AppImage or the pacman package manually. The AppImage may require chmod +x. No GitHub Release or automatic-update feed is published by this job.

SHA256SUMS.txt records the packaged files; oto-sbom.cdx.json records the production dependency inventory. GitHub Actions build provenance is not the same as a published Sigstore installer attestation. Production signing, published installer attestation and actual automatic-upgrade testing remain separate release requirements. The release branch and main remain untouched.
