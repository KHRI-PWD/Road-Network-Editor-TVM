# KHRI Road Network Editor • Thiruvananthapuram

[Open the editor](https://khri-pwd.github.io/Road-Network-Editor-TVM/)

## Individual use

Open **Upload sections** and select one or more modern GeoPackages, named by section. Use trusted, closed files with all pending QGIS edits saved. Work on copies. Select the section, line layer and road. Drag segments or vertices to adjust the shape. Enable snapping for nearby roads. Click out of a field to apply its value. The map reports approximate length in kilometres. Check and update stored length attributes manually in the units required by your template. Reset road restores the values from when that layer opened.

**Save draft** and **Mark complete** in local mode only affect this tab. Download each section before closing. Send the corrected file to KHRI through the approved channel. Verify it in QGIS before merging into the register.

## Shared editing

The static site requires a separately hosted API for cross-device access. Run server.mjs with Node 24 on a KHRI-managed host behind a dedicated HTTPS reverse proxy forwarding to 127.0.0.1 port 8080. Allow request bodies up to 64 MiB and forward Authorization and OPTIONS. Configure rate limits and restrict access to intended staff. Set the following environment variables in the host's secret manager.

- ADMIN_KEY — a long random secret of at least 32 characters
- DB_PATH — absolute path to a writable persistent SQLite file outside the public web root
- ORIGIN — defaults to https://khri-pwd.github.io

Run `node server.mjs` under a service manager. Back up the database regularly. Never commit secrets, section links, databases or road files. The database contains private links and original and current files. The service does not retain intermediate revisions.

1. Select **Shared workspace**, enter the server origin and admin key, then upload the section files. Each filename must be unique.
2. Select one section and **Copy section link**. Send it privately to the assigned editor. Anyone with that link can read and replace that entire section until completion. Use a separate file per section and exclude unrelated layers. This pilot assumes trusted editors. It does not authenticate individual staff or validate submitted changes against the original.
3. The editor checks the server address and clicks **Connect**, makes corrections and saves drafts. Mark complete locks the section. A stale save is rejected. Download a copy before refreshing to reconcile conflicting edits.
4. KHRI uses **Refresh sections**, selects a completed section and downloads the GeoPackage. Admin can reopen a section for revision. To revoke a link, rotate that section's key in the database.

Supports ordinary 2D LineString and MultiLineString road layers with integer feature IDs in EPSG 4326, 3857, 32643 and 32644. Uses OpenStreetMap tiles and third-party CDN libraries. Check organisational data policy before use. Validate topology, chainages and lengths in QGIS. Use a small pilot before wider rollout.
