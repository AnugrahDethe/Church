# MyChurchly Python backend

Run these PowerShell commands from backend with Python 3.14 installed.

    python -m venv .venv
    .venv\Scripts\python.exe -m pip install -r python_api/requirements.txt
    .venv\Scripts\python.exe -m python_api

Use the existing backend/.env with SUPABASE_URL, SUPABASE_ANON_KEY and
SUPABASE_SERVICE_ROLE_KEY. Keep the service key on the server. Use a test
Supabase project for write tests. The default port is 3000. Stop any Node
server using that port before switching. Set HOST=127.0.0.1 for desktop-only
testing. The default bind address allows LAN access. Check GET /health.
Keep one process and one instance for in-memory meeting state, pending
confirmations, rate limits and PDF jobs.

Use MEETING_PROVIDER=webrtc for direct calls. For sfu use the existing
LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET for the media service. The browser client is bundled in meeting/ with its license.
In-app camera access on phones requires HTTPS. Scanned PDFs require
Tesseract on PATH and the bundled tessdata files.

## Local checks

    .venv\Scripts\python.exe -m unittest discover -s python_api -t .

The tests check the saved 69-route inventory and use simulated data.
They do not require production accounts or write to Supabase.

## Render

Use backend as the Docker context and its default Dockerfile. Set APP_ENV
to production. Keep the health check at /health and the Supabase settings.
Use staging credentials for validation. To build locally from backend run

    docker build -t mychurchly-python .
    docker run --rm -p 127.0.0.1:3000:3000 --env-file .env -e PORT=3000 -e APP_ENV=production mychurchly-python

Verify authenticated organization switching, member roles, invitation links,
uploads, receipt downloads, statement totals and layouts, custom PDF imports,
and two-device calls in staging before changing production. Check storage
persistence separately for any local files. The previous server is available in Git history.
