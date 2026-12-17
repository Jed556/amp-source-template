# Auto MIDI Player Discovery Add-on Template

Build and deploy a **MIDI Source add-on** for [Auto MIDI Player (AMP)](https://github.com/Jed556/AutoMidiPlayer) using zero-dependency Node.js 22 serverless functions.

Once deployed over HTTPS, anyone can paste your add-on's `manifest.json` URL into AMP's **Settings → MIDI Sources** to browse, search, preview, and download MIDIs from your catalog directly inside the **Discover** page.

> **Related AMP guides:** [Using Discover](https://github.com/Jed556/AutoMidiPlayer/wiki/How-to-Use#discover) · [Adding & Managing MIDI Sources](https://github.com/Jed556/AutoMidiPlayer/wiki/How-to-Use#settings-midi-sources)

---

## Optional Cloudflare verification

If Cloudflare protects your public JSON API, keep `manifest.json` accessible and add `"cloudflare": { "origin": "https://source.example" }` to the manifest. Use the manifest's exact HTTPS origin without a trailing slash. Omit this field for unprotected sources and sources with accounts.

AMP recognizes HTTP 403 with [Cloudflare's challenge header](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/detect-response/) on that origin. It opens the site in a private verification window when a catalog request needs it. A background health check can offer verification in Health. Neither a generic 403 nor a 5xx error opens the window. A challenge on a different upstream host needs a reviewed adapter in AMP.

## Using an Add-on in Auto MIDI Player

If you want to install a deployed MIDI Source add-on into AMP:

- **One-click add:** Open the deployed HTTPS add-on dashboard (`/`) in your browser and click **Add to Auto MIDI Player** (`automidiplayer://add-source?url=...`). This opens Auto MIDI Player directly to **Settings → MIDI Sources** and installs the add-on automatically (portable builds should be launched once beforehand so they can register the `automidiplayer://` protocol handler on Windows, macOS, or Linux).
- **Manual add:**

1. Open **Auto MIDI Player** and go to **Settings → MIDI Sources**.
2. Paste the add-on's public HTTPS URL (for example `https://example.com` or `https://example.com/manifest.json`) into the **Source manifest URL** box.
   - If you paste only an origin (`https://example.com`), AMP automatically checks `/manifest.json` at that origin.
3. Click **+** (**Add source**). AMP validates the manifest, adds the source as a **Custom** source, and shows **Source connected** when reachable.
4. Make sure the toggle next to the source is turned **on**, then open the **Discover** tab to browse, preview, and download songs.

> [!NOTE]
> AMP requires a **public HTTPS** URL without embedded credentials, URL fragments, redirects, or private/loopback IP addresses. Localhost URLs such as `http://127.0.0.1:3000` are for local testing only and cannot be imported into the desktop app until deployed to HTTPS.

---

## How to Build Your Own Add-on

### Prerequisites

- **Node.js 22** or later (everything runs on Node built-ins — no `npm install` needed).
- A hosting provider that supports HTTPS and Node serverless functions or Node HTTP routing (configured out of the box for [Vercel](https://vercel.com/)).

### Step 1: Clone and run the local sample server

This template ships with a working offline **Middle C** sample song so you can test the entire workflow immediately:

```bash
git clone https://github.com/Jed556/amp-source-template.git my-amp-source
cd my-amp-source
npm start
```

With the server running, test the sample endpoints locally:

- Manifest: <http://127.0.0.1:3000/manifest.json>
- Browse catalog: <http://127.0.0.1:3000/api/browse>
- Search catalog: <http://127.0.0.1:3000/api/search?q=piano>
- Song details: <http://127.0.0.1:3000/api/details?id=middle-c>
- Health: <http://127.0.0.1:3000/api/health>

Run the built-in test suite anytime to check contract compliance:

```bash
npm test
```

### Step 2: Configure `public/manifest.json` and icon

Update [`public/manifest.json`](public/manifest.json) with your add-on's permanent identity and supported endpoints:

```json
{
  "protocolVersion": 1,
  "templateVersion": "0.3.2",
  "id": "my-midi-catalog",
  "name": "My MIDI Catalog",
  "icon": "/icon.png",
  "endpoints": {
    "browse": "/api/browse",
    "search": "/api/search",
    "details": "/api/details?id={id}",
    "preview": "/api/preview?id={id}",
    "download": "/api/download?id={id}",
    "health": "/api/health"
  }
}
```

- **`protocolVersion`** identifies the API contract. Use `1` for this template. Adding an optional endpoint or moving a path on the same HTTPS origin is compatible. Increment this number for breaking API changes.
- **`templateVersion`** records the upstream template release you have adopted, currently `0.3.2`. Update it when you bring your add-on up to date. Your add-on’s own package version can advance independently. AMP shows **Outdated Add-on** for missing, invalid, or pre-`0.3.0` template information or an older protocol.
- **`minAppVersion`** is an optional semantic version. Set it to the first released AMP version supporting a feature your add-on requires, such as its sign-in method. A newer required app or protocol, or an unsupported sign-in contract, produces **Outdated App**. Both warnings allow compatible public operations to continue.
- **`id`**: Permanent unique identifier for your source (max 200 characters). Keep item `id`s stable too, because AMP tracks downloaded songs and **Recents** by `(sourceId, itemId)`.
- **`name`** appears when hovering over the source icon on a Discover card and in **Settings → MIDI Sources**.
- **`icon`**: Optional path (such as `/icon.png`) or public HTTPS URL for your source icon. Replace [`public/icon.png`](public/icon.png) with your own icon image.
- **`endpoints`**: `browse` is required. All endpoint paths must resolve to the same HTTPS origin as your manifest. Remove any optional endpoint (`search`, `details`, `preview`, `download`, `health`) that your source does not support, and adjust [`test/source.test.js`](test/source.test.js) accordingly.

### Step 3: Connect your catalog (`lib/provider.js`)

Choose whichever integration model fits your data:

#### Option A: Static or hosted JSON catalog (`SOURCE_CATALOG_URL`)

The included adapter in [`lib/provider.js`](lib/provider.js) can load a JSON array from a public HTTPS URL set in the `SOURCE_CATALOG_URL` environment variable (up to 1 MiB, with relative media paths resolved against the catalog URL's origin):

```json
[{
  "key": "study-1",
  "name": "Piano Study",
  "genres": ["Study"],
  "programs": ["Piano"],
  "artist": "Traditional",
  "arranger": "AMP Example",
  "uploader": "AMP Example",
  "artwork": "./art/study-1.png",
  "arrangerAvatar": "./avatars/example.png",
  "uploaderAvatar": "./avatars/example.png",
  "difficulty": "Beginner",
  "file": "./files/study-1.mid",
  "sample": "./previews/study-1.mid"
}]
```

#### Option B: Custom API or database adapter

For dynamic sources or large catalogs:

1. Replace `getCatalog()` (and upstream fetching) in [`lib/provider.js`](lib/provider.js) to query your API or database and map each record to the AMP v1 item shape.
2. For large catalogs that should not be loaded into memory at once, replace the in-memory paging/filtering in [`lib/api.js`](lib/api.js) (or adjust the `createRouter` action dispatch in [`lib/api.js`](lib/api.js)) to pass queries and opaque cursors straight to your backend.
3. Include helpful `details` labels:
   - **`Artist`**, **`Arranger`**, and **`Uploader`** appear cleanly on cards and become clickable user filters in AMP's Details sidebar when `search` is enabled.
   - **`Artist`** (and title/artwork) is also saved automatically into the song's library entry when downloaded in AMP.
   - **`BPM`** and **`Downloads`** are formatted automatically on cards and details panels.

### Step 4: Verify with `npm test`

Run:

```bash
npm test
```

The default test suite starts a local server against your manifest endpoints and verifies:
- `browse`, `search` (including `field` filtering), `details`, `preview`, and `download` responses,
- pagination cursor handling,
- PNG and MIDI magic-byte integrity (`public/` sample assets), and
- HTTP `400`, `404`, `405`, and `502` error formatting.

### Step 5: Deploy to a public HTTPS host

#### Deploying on Vercel (recommended)

1. Push your repository to GitHub (or import the project directory directly in Vercel).
2. Set the project root to your template folder.
3. Choose Framework Preset: **Other**.
4. Select **Node.js 22.x**.
5. Set **Output Directory** to `public`. The repository configures `npm run build` to record the timestamp used for dashboard uptime.
6. Optional environment variables in Vercel Project Settings:
   - `SOURCE_CATALOG_URL`: public HTTPS JSON catalog URL for the built-in adapter.
   - `SOURCE_WEBSITE_URL` / `SOURCE_WEBSITE_LABEL`: source website URL and label linked in the status dashboard header.
   - Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL` and `KV_REST_API_TOKEN`) for shared traffic history. It retains request and response counts, health polls, peak concurrency observed on one instance, last request time, the last 200 latency samples, and the one-minute activity chart across cold starts. Without shared storage, counters last for the current server instance.
7. Deploy, then open `https://<your-deployment>/` (status dashboard), `https://<your-deployment>/manifest.json`, and `https://<your-deployment>/api/browse` in your browser to confirm everything works.

On other Node.js HTTPS hosts, run `npm run build` once per deployment and serve static files in `public/` and functions under `api/` at the matching paths. A local checkout run without a build uses the modification time of `package.json`.

### Step 6: Load it into AMP (or submit to the Official Directory)

- **Use immediately as a Custom source:** Copy your deployed `https://<your-deployment>/manifest.json` URL and follow [Using an Add-on in Auto MIDI Player](#using-an-add-on-in-auto-midi-player).
- **Optional — Official directory inclusion:** If you want your source listed in AMP's verified directory presets, open an issue or PR on Auto MIDI Player with your public HTTPS manifest URL, permanent source `id`, and all allowed API and media CDN origins for review. Verification belongs to the directory and client; manifests themselves have no self-signed verified flag.

---

## Project Structure

| File / Folder | Purpose |
| --- | --- |
| `public/index.html`, `styles.css`, `dashboard.js`, `piano.js` | Status, metrics, cache telemetry, and interactive piano web dashboard served at `/` |
| `public/manifest.json` | Source ID, display name, icon path, and supported v1 endpoint paths |
| `public/icon.png` | Default source icon served at `/icon.png` |
| `public/midi/`, `public/art/`, `public/avatars/` | Bundled sample MIDI and image assets for offline testing |
| `lib/provider.js` | Catalog loader, cache stats, source info, and field mapper (edit this first for your catalog) |
| `lib/metrics.js` | Live traffic, CPU, memory, disk, cache, and upstream health telemetry collector |
| `lib/api.js` | Shared HTTP handler & unified router implementing pagination, search, validation, status, and caching headers |
| `api/index.js` & `vercel.json` | Single unified Vercel serverless entry point routing `/api/:action` so `/api/status` shares warm state |
| `dev.js` | Local Node HTTP server serving `public/` assets and `/api/*` routes |
| `test/source.test.js` | Automated contract and status/metrics tests (`npm test`) |

---

## Protocol v1 Reference

All manifest endpoints use HTTP `GET` on paths relative to the manifest's origin. Clients URL-encode each item ID substituted for `{id}`. Return JSON for every response; AMP owns UI layout and renders all metadata as plain text.

### Endpoints

Open `GET /api/health` for the dashboard’s uncached JSON snapshot. The existing `/api/status` route returns the same data. Both routes count as health polls. `status` reports upstream health and `traffic.persistence` shows whether shared storage is available. Current concurrency, CPU, memory, and cache describe the serving instance.

AMP checks the advertised public health endpoint for connected sources in **Settings → MIDI Sources**. The heart button also works on disconnected sources and sends no account cookies. Keep this endpoint on the manifest origin and exclude secrets from its response. For a custom probe, report the latest HTTP status as a number in `service.upstream.httpStatus` or `null` if no HTTP response arrived. AMP displays a 5xx tag for a failing endpoint or upstream, even when the health snapshot itself returns HTTP 200. Historical traffic counters do not trigger this tag.

| Action | Request | Success Response (`200`) |
| --- | --- | --- |
| **Browse** (`browse`) | Optional `?cursor=<opaque>` | `{ "items": Item[], "nextCursor": string \| null }` |
| **Search** (`search`) | `?q=<query>`, optional `&field=artist\|arranger\|uploader`, optional `&cursor=<opaque>` | `{ "items": Item[], "nextCursor": string \| null }` |
| **Details** (`details`) | `{id}` substituted with URL-encoded item ID | Single `Item` object |
| **Preview** (`preview`) | `{id}` substituted with URL-encoded item ID | `{ "url": "<https-or-relative-midi-url>" }` |
| **Download** (`download`) | `{id}` substituted with URL-encoded item ID | `{ "url": "<https-or-relative-midi-url>" }` |
| **Health** (`health`) | `GET /api/health` | Current service status and dashboard metrics |

### Item schema

```json
{
  "id": "study-1",
  "title": "Piano Study",
  "artwork": "/art/study-1.png",
  "tags": ["Study"],
  "instruments": ["Piano"],
  "details": [
    { "label": "Artist", "value": "Traditional" },
    { "label": "Arranger", "value": "AMP Example", "avatar": "/avatars/example.png" },
    { "label": "BPM", "value": "120" },
    { "label": "Downloads", "value": "1500" }
  ],
  "canPreview": true,
  "canDownload": true
}
```

- Omit empty fields or return empty arrays where data is absent (`nextCursor: null` indicates the last page).
- Relative `icon`, `artwork`, `avatar`, and preview/download `url` values are resolved against the source origin (or your catalog URL origin in `lib/provider.js`).
- AMP validates response sizes, blocks redirects/credentials/private IPs, restricts endpoints and media URLs for custom sources to the manifest origin (unless listed as verified media origins in the official directory), and checks MIDI (`MThd`) and image bytes before playback, display, or import.

### Error responses & caching

- Return `{ "error": "message" }` with standard status codes (`400` invalid input, `404` unknown item or missing media, `405` non-`GET`, `502` upstream catalog unavailable).
- The template sets `Cache-Control: public, max-age=60, s-maxage=300` on `200` responses and `no-store` on errors. Switch to `Cache-Control: private, no-store` if your API returns user-specific results or short-lived signed download URLs.

---

## Legal, Ownership & Takedowns (DMCA)

- **Official vs. Third-Party Add-ons:** Only MIDI Source add-ons explicitly marked as **Official** inside Auto MIDI Player are made and maintained by Jed556. Third-party or **Custom** add-ons built from or deployed using this template are independently created, hosted, and operated by their respective owners and are not made, hosted, or endorsed by Auto MIDI Player or Jed556.
- **Add-on Owner Responsibility:** Anyone deploying an add-on using this template is solely responsible for the catalog, MIDI files, artwork, metadata, and copyright compliance of their service, including responding to DMCA or content takedown requests.
- **DMCA & Takedown Requests:** Rights holders seeking content removal or submitting copyright/DMCA takedown notices should contact the respective add-on owner (or the upstream catalog host serving the files) directly. For issues specifically concerning an **Official** add-on maintained by Jed556, contact Jed556 via the [Auto MIDI Player GitHub repository](https://github.com/Jed556/AutoMidiPlayer).
