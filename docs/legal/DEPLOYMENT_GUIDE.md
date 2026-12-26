# Phishtra Enterprise Deployment & Multi-Platform Administration Guide

**Document Version:** 2.4-Enterprise  
**Target Audience:** Enterprise IT Administrators, Systems Engineers, SecOps  

---

## 1. Overview & Architectural Fleet Strategy

Phishtra is designed for frictionless enterprise deployment across heterogeneous fleets:
- **Windows Desktops & Laptops:** Native MSI/NSIS background installer with automatic startup and native messaging bridge.
- **Corporate Browsers:** Force-installed via Chrome/Edge Enterprise Group Policy and Firefox `policies.json`.
- **Mobile Fleet:** Zero-touch rollout via Apple Business Manager / Jamf (iOS) and Microsoft Intune / Android Enterprise (Android).
- **Licensing Core:** Docker Compose or Kubernetes deployment behind an enterprise reverse proxy.

---

## 2. Windows Desktop Enterprise Deployment (SCCM / Intune / GPO)

### 2.1 Silent Installation via MSI / Executable
Execute the silent installer command through your enterprise deployment software:

```powershell
# Silent unattended installation
Start-Process -FilePath "phishtra-desktop-setup.exe" -ArgumentList "/S", "/ALLUSERS=1" -Wait

# Or using MSI (if packaged)
msiexec.exe /i "phishtra-desktop.msi" /qn /norestart ALLUSERS=1
```

### 2.2 Automated License Activation via Registry / CLI
Automate enterprise seat binding at install time:

```powershell
# Set corporate license key in machine registry
New-Item -Path "HKLM:\Software\Phishtra" -Force | Out-Null
Set-ItemProperty -Path "HKLM:\Software\Phishtra" -Name "LicenseKey" -Value "CORP-XXXX-XXXX-XXXX"

# Register Native Messaging Bridge for Chrome & Edge
powershell -ExecutionPolicy Bypass -File .\apps\desktop\scripts\register-native-host.ps1
```

---

## 3. Browser Extension Enterprise Force-Installation

### 3.1 Google Chrome (Group Policy / Registry)
Deploy via GPO at `Computer Configuration > Administrative Templates > Google Chrome > Extensions`:

```reg
[HKEY_LOCAL_MACHINE\SOFTWARE\Policies\Google\Chrome\ExtensionInstallForcelist]
"1"="<CHROME_EXTENSION_ID>;https://clients2.google.com/service/update2/crx"
```

### 3.2 Microsoft Edge (Intune / Group Policy)
Deploy via GPO at `Computer Configuration > Administrative Templates > Microsoft Edge > Extensions`:

```reg
[HKEY_LOCAL_MACHINE\SOFTWARE\Policies\Microsoft\Edge\ExtensionInstallForcelist]
"1"="<EDGE_EXTENSION_ID>;https://edge.microsoft.com/extensionwebstorebase/v1/crx"
```

### 3.3 Mozilla Firefox (`policies.json`)
Deploy `policies.json` to `%ProgramFiles%\Mozilla Firefox\distribution\policies.json`:

```json
{
  "policies": {
    "ExtensionSettings": {
      "phishtra@phishtra.com": {
        "installation_mode": "force_installed",
        "install_url": "https://addons.mozilla.org/firefox/downloads/latest/phishtra/latest.xpi"
      }
    }
  }
}
```

---

## 4. Mobile Fleet Rollout (iOS & Android)

### 4.1 Android Enterprise (Microsoft Intune / Google Workspace)
1. Add Phishtra to Managed Google Play.
2. Target the corporate device group.
3. Configure Managed App Configuration:
   - `license_key`: String value `CORP-XXXX-XXXX-XXXX`
   - `vpn_always_on`: Boolean `true`
   - `quic_blocking`: Boolean `true`

### 4.2 iOS Fleet (Apple Business Manager / Jamf Pro)
1. Assign Phishtra through Apple Volume Purchase Program (VPP).
2. Push configuration profile with App Group entitlements (`group.com.phishtra.shared`).
3. Enable SMS Fraud Filter (`MessageFilterExtension`) via MDM payload settings.

---

## 5. Licensing Backend Container Deployment

### 5.1 Docker Compose Production Stack
Deploy the licensing microservice with automated SQLite/PostgreSQL persistence:

```bash
cd backend/licensing-service
docker-compose up -d --build
```

### 5.2 Health Verification
Verify API readiness and cryptographic state:

```bash
curl -f http://localhost:8080/health
# Response: {"status":"healthy","version":"1.0.0","service":"phishtra-licensing"}
```

---
*For technical deployment assistance, contact: phishtra.security@gmail.com.*
