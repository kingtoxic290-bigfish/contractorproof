# ClamAV production configuration

## Scanner implementation (real, not mocked)

`backend/src/services/scanner/ClamavScanner.ts` invokes the system `clamscan`
binary directly through Node `child_process.execFile`. It is **not** mocked:
when `clamscan` is installed, scans run against the real ClamAV engine. In this
environment `clamscan` (ClamAV 1.4.5) is present at `/usr/bin/clamscan`, and the
EICAR test sample is detected as infected (exit code 1) while clean files return
exit code 0.

## Fail-closed behaviour (production)

`scanOrReject` in `backend/src/services/scanner/index.ts` and `EvidenceService`
in `backend/src/services/evidence/evidence.service.ts` enforce fail-closed in
`NODE_ENV=production`:

| Outcome | Production handling |
|---|---|
| Scanner throws / crashes | `SCANNER_UNAVAILABLE`, upload rejected |
| `clamscan` timeout | `SCAN_INDETERMINATE`, upload rejected |
| `clamscan` unavailable (not installed / not running) | `SCANNER_UNAVAILABLE`, upload rejected |
| `clamscan` exit code 1 (infected) | `MALWARE_DETECTED`, upload rejected |
| `clamscan` other non-zero exit (indeterminate) | `SCAN_INDETERMINATE`, upload rejected |
| `clamscan` exit code 0 (clean) | Upload proceeds |

In development, scanner unavailability skips scanning instead (a deliberate,
development-only bypass that never applies in production).

## Temporary file safety

`runClamscan` creates a unique directory via `mkdtemp(path.join(os.tmpdir(),
"cp-scan-"))`, writes the buffer to a sanitized filename inside it, and removes
the whole directory in a `finally` block with `rm(tmpDir, { recursive: true,
force: true })`. The cleanup runs on every outcome: clean, infected, error, and
timeout. Temporary files never persist after a scan.

## Persistent clamd (recommended for production)

By default (`CLAMAV_HOST` / `CLAMAV_PORT` unset) each upload shells out to a
standalone `clamscan` which starts the ClamAV engine itself — roughly a 27-second
startup cost per upload. Avoid this in production by running a persistent
`clamd` daemon and pointing the scanner at it:

- `CLAMAV_HOST=127.0.0.1` (or the clamd service address)
- `CLAMAV_PORT=3310`
- `CLAMAV_TIMEOUT_MS=30000` (optional, default 30s)

When `CLAMAV_HOST` and `CLAMAV_PORT` are set, `ClamavScanner.useClamd` is true
and scans use `clamscan --host <host>:<port> <file>`, which streams the file to
the already-running `clamd` over TCP. The per-upload cost is then a fast client
round-trip instead of a cold engine start.

## Recommended production deployment

1. Install ClamAV (`clamscan`, `clamd`, `freshclam`) on the backend host or a
   dedicated scanner service.
2. Start `clamd` as a persistent service bound to `CLAMAV_HOST:CLAMAV_PORT`.
3. Set `CLAMAV_HOST` and `CLAMAV_PORT` in the backend production environment
   (see `.env.example`).
4. Keep virus definitions current with `freshclam` (see below).
5. Confirm `clamscan --version` succeeds at startup; `isAvailable()` caches the
   availability check after the first probe.

## freshclam virus-definition update procedure

ClamAV detection depends on up-to-date virus definitions. In this environment the
database was older than 7 days and `clamscan` warned accordingly. In production:

1. Run `freshclam` to download the latest `.cvd` / `.cld` definition files.
   Example: `freshclam` (runs as the `clamd`/clamav user with write access to
   the definition directory, e.g. `/var/lib/clamav`).
2. Run `freshclam` on a schedule (e.g. hourly via cron/systemd timer) so
   definitions never age past the 7-day staleness warning.
3. After a definition update, reload `clamd` so it picks up the new database
   (`systemctl reload clamav-daemon` or equivalent; a restart is also safe).
4. Verify with `clamscan --version` (reports the database version) and by
   scanning the EICAR test file, which must be detected as infected.

Environment variables (add to production env, see `.env.example`):

```
CLAMAV_HOST=127.0.0.1
CLAMAV_PORT=3310
CLAMAV_TIMEOUT_MS=30000
```

Do not rely on a standalone `clamscan` cold start for every upload in
production; use a persistent `clamd` as described above.
