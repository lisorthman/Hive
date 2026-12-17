# SAST / DAST summary (R5 focus)

Scan date: 17 December 2026. Scope: whole Hive repository (backend + frontend), with R5 (security logging & monitoring) in focus.
Remediation commit: `50f3af1`.

## Tools

- **Semgrep OSS 1.189.0 (SAST)**: Static analysis of the whole repository (backend + frontend, 175 files, 255 rules). Rulesets: p/javascript, p/typescript, p/nodejs, p/nodejsscan, p/react, p/owasp-top-ten, p/security-audit, p/secrets. Run in Docker with metrics disabled.
- **npm audit, npm 11.14.1 (SCA)**: Known-vulnerable third-party packages in backend/ and frontend/ (package-lock.json).
- **OWASP ZAP 2.17.1 (DAST)**: Passive baseline scan of the React frontend; active API scan of 93 backend URLs from an OpenAPI description of 20 endpoints, authenticated as a volunteer to probe admin-only routes. Run against a throwaway local MongoDB, never the shared database.

## Raw results (before → after remediation)

| Scan | Before | After |
|------|--------|-------|
| Semgrep findings | 35 | 34 (+1 positive 'X-Powered-By removed' check) |
| npm audit backend | 10 (3 critical, 6 high, 1 moderate) | 0 |
| npm audit frontend | 24 (4 critical, 14 high, 5 moderate, 1 low) | 11 (4 high, 7 moderate) |
| ZAP frontend baseline | 7 warnings, 0 failures (61 passed) | (production headers planned, Z-01) |
| ZAP API active scan | 4 warnings, 0 failures (117 passed) | 0 warnings, 0 failures (120 passed) |

No findings were reported in the R5 logging code itself (`utils/securityLog.js`, `middleware/securityMonitor.js`, `controllers/security.js`, `models/Security*.js`, `SecurityMonitorPanel.tsx`).

## Triaged findings

| ID | Finding | Location | CWE / OWASP 2025 | Severity | Status | Owner |
|----|---------|----------|------------------|----------|--------|-------|
| S-01 | NoSQL operator injection in partner invite | `backend/controllers/crisis.js:384` | CWE-943 / A05:2025 Injection | Medium | Planned | R4 (input validation) |
| S-02 | NoSQL injection reported on other findOne() calls | `attendance.js:124/188/223, auth.js:75/188/345/381, crisis.js:385, reviews.js:30/57/70` | CWE-943 / A05:2025 Injection | Info | False positive | R4 (input validation) |
| S-03 | Hard-coded passwords in seed scripts | `backend/scripts/seedAdmin.js:13,18; seedDemoData.js:27` | CWE-798 / A07:2025 Authentication Failures | Low | Planned | Group (seed scripts) |
| S-04 | API base URL hard-coded as plain HTTP | `frontend/src/lib/auth.ts:1 (+ attendance, events, instances, series)` | CWE-319 / A04:2025 Cryptographic Failures | Medium | Planned | Group (frontend) |
| S-05 | Possible path traversal in res.sendFile | `backend/controllers/admin.js:69` | CWE-73 / A01:2025 Broken Access Control | Info | False positive | R2 (access control) |
| S-06 | Predictable upload file names (Math.random) | `backend/middleware/uploadImpactMedia.js:18` | CWE-338 / A04:2025 Cryptographic Failures | Low | Fixed | R5 |
| S-07 | SHA-1 used in compromised-password check | `backend/utils/compromisedPassword.js:7` | CWE-328 / A04:2025 Cryptographic Failures | Info | Accepted | R1 (authentication) |
| S-08 | Timing attack on password comparison | `frontend/src/pages/auth/Register.tsx:46` | CWE-208 / A04:2025 Cryptographic Failures | Info | False positive | Group (frontend) |
| S-09 | Hard-coded user name | `frontend/src/lib/geocoding.ts:15` | CWE-798 / A07:2025 Authentication Failures | Info | False positive | Group (frontend) |
| M-01 | Unrestricted image type and client extension kept on public uploads | `backend/middleware/uploadImpactMedia.js` | CWE-434 / CWE-79 / A05:2025 Injection | High | Fixed | R5 |
| D-01 | 10 vulnerable backend packages (3 critical, 6 high, 1 moderate) | `backend/package-lock.json` | CWE-1395 / A03:2025 Software Supply Chain Failures | Critical | Fixed | R5 |
| D-02 | 13 of 24 vulnerable frontend packages fixed (incl. 4 critical) | `frontend/package-lock.json` | CWE-1395 / A03:2025 Software Supply Chain Failures | Critical | Fixed | R5 |
| D-03 | Firebase SDK pulls in vulnerable gRPC (4 high) | `frontend/package.json (firebase)` | CWE-1395 / A03:2025 Software Supply Chain Failures | High | Planned | Group (frontend) |
| D-04 | Moderate ReDoS in lint tooling (7 moderate) | `frontend dev dependencies` | CWE-1333 / A03:2025 Software Supply Chain Failures | Low | Accepted | Group (frontend) |
| Z-01 | Frontend missing security headers (CSP, anti-clickjacking, nosniff, Permissions-Policy) | `Frontend (Vite dev server)` | CWE-693 / A02:2025 Security Misconfiguration | Medium | Planned | Group (deployment) |
| Z-02 | Server leaks X-Powered-By: Express | `Backend (all responses)` | CWE-200 / A02:2025 Security Misconfiguration | Low | Fixed | R5 |
| Z-03 | Missing X-Content-Type-Options and Cross-Origin-Resource-Policy on API | `Backend (all responses)` | CWE-693 / A02:2025 Security Misconfiguration | Low | Fixed | R5 |
| Z-04 | Unexpected HTML content type on unknown routes | `Backend 404 handler` | CWE-209 / A10:2025 Mishandling of Exceptional Conditions | Info | Fixed | R5 |

Status totals: Fixed: 7, Planned: 5, Accepted: 2, False positive: 4.

## False positives and accepted findings

- **S-02 NoSQL injection reported on other findOne() calls** (False positive): Values come from Express route parameters (always strings), req.user.id, an explicit typeof check (R1 login) or are coerced with .trim()/String() before the query, so an operator object cannot reach MongoDB.
- **S-05 Possible path traversal in res.sendFile** (False positive): The path comes from resolveNgoDocumentPath(), which keeps only the base name, requires .pdf and checks the resolved path stays inside private storage. The route is admin-only.
- **S-07 SHA-1 used in compromised-password check** (Accepted): The Have I Been Pwned k-anonymity API requires a SHA-1 prefix; SHA-1 is not used to store passwords (bcrypt is).
- **S-08 Timing attack on password comparison** (False positive): Browser-side check that 'password' equals 'confirm password', both typed by the same user. No secret is compared.
- **S-09 Hard-coded user name** (False positive): The value is the User-Agent contact string required by the OpenStreetMap Nominatim usage policy, not a credential.
- **D-04 Moderate ReDoS in lint tooling (7 moderate)** (Accepted): Development-only tooling; not shipped to users.

## Scan limitations

- Semgrep could not parse two JSX files (`AdminDashboard.tsx`, `VolunteerDashboard.tsx`) and two rules timed out (`regex_dos` on `seedDemoData.js`, `node_ssrf` on `EventDetail.tsx`); these files were reviewed manually.
- DAST ran against a local development build (Vite dev server, throwaway MongoDB), not a production deployment.

## R5 evidence during the DAST attack

- 1006 security events recorded, 992 counted toward brute-force alerts.
- `access_denied / role_not_permitted`: 751 (Volunteer token probing admin-only routes (R2/R5))
- `rate_limited / ip_rate_limit_exceeded`: 221 (R1 login rate limit blocking ZAP's login attacks)
- `login_failure / unknown_account`: 19 (Fuzzed login attempts)
- `security_alert_raised`: 4 (2 account alerts, 1 IP alert, 1 integrity alert)
- `log_integrity_check / failed`: 3 / 2 (Verify runs before and after a deliberate edit)
- Alerting: 3 brute-force alerts (not hundreds): de-duplicated within the 5-minute window; one notification per alert per admin.
- Integrity: 996 records, seq 1–996: INTACT (exit 0); Record seq 500 edited in MongoDB → TAMPERED, 'seq 500: hash_mismatch' (exit 1) and a critical alert.

## Files

- `sast/semgrep.json`, `sast/semgrep.sarif`, `sast/semgrep-after.json`
- `sast/npm-audit-{backend,frontend}.json` and `*-after.json`
- `dast/frontend-baseline.{html,json}`, `dast/api-scan.{html,json}`, `dast/api-scan-after.{html,json}`, `dast/hive-openapi.json`, `dast/r5-evidence.json`
