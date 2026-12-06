# Auto MIDI Player Discovery source template

Publish a MIDI catalog through a small HTTPS API. Discovery can use the manifest to browse, search, show details, and resolve preview or download links. The bundled Middle C exercise works offline. This is a proposed v1 provider contract for the desktop integration.

## Run locally

Use Node.js 22 and run `npm start`. Open <http://127.0.0.1:3000/manifest.json> or <http://127.0.0.1:3000/api/search?q=piano>. Run `npm test` to exercise the contract. The project uses Node built-ins and requires no dependency installation.

## Create a source

1. Set your permanent source ID and display name in `public/manifest.json`. Keep item IDs stable across refreshes. Discovery identifies items by source ID and item ID together.
2. Adapt `lib/provider.js` to your upstream API. To try the included JSON adapter, set the server environment variable `SOURCE_CATALOG_URL` to a fixed public HTTPS URL serving an array like the example below. The adapter accepts media from that catalog's origin. For providers with a separate CDN, explicitly allow its origin and include it in the directory submission.
3. For a large or searchable upstream catalog, implement its native paging and search in the API layer. The example adapter reads up to 1 MiB and paginates in memory. Its responses are public and cacheable for one minute on clients and five minutes on shared caches. Use private, non-cacheable responses for personalized results or expiring media grants.
4. Import this folder as the project root on Vercel, select **Other**, use Node.js 22, leave the build command empty, and serve static output from `public`. The files in `api/` are Node functions. Check the deployed manifest, search, and MIDI URLs before submitting.
5. Submit the HTTPS manifest URL, source ID, and allowed API and media origins to the Discovery directory for review. Verification belongs to the directory and client. The template supplies no signing keys or self-issued verification flag.

Example upstream record:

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

## Proposed v1 contract

All manifest endpoints use GET and paths relative to the source origin. Clients URL-encode each item ID substituted for `{id}`. Remove unsupported actions from the manifest. The source returns data as JSON. Discovery owns layout and renders metadata as plain text.

| Action | Inputs | Successful response |
| --- | --- | --- |
| Browse | Optional opaque `cursor` | `{ items, nextCursor }` |
| Search | `q`, optional `field` (`artist`, `arranger`, `uploader`), optional opaque `cursor` | Same page shape as browse |
| Details | Item ID | One item |
| Preview, download | Item ID | `{ "url": "..." }` pointing to a MIDI file |

Manifests may include an optional `icon` path or public HTTPS URL. Items contain `id`, `title`, optional `artwork`, optional string arrays `tags` and `instruments`, optional `details` entries with string `label`, `value`, and optional `avatar`, and per-item booleans `canPreview` and `canDownload`. Hide empty sections. A null next cursor marks the last page. Resolve relative media and image URLs against the source origin. The client should enforce its reviewed origins on links and redirects and validate the MIDI or image bytes before playback, import, or display.

Errors use `{ "error": "message" }`. The example returns 400 for invalid inputs, 404 for unknown items or unavailable media, 405 for unsupported methods, and 502 when the upstream catalog cannot be read.
