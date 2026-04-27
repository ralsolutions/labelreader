# Label Reader — RAL

AI-powered survey label reader for rope access work. Take a photo of a yellow tape label, and the app reads it automatically using Claude vision API.

## Architecture

- **Frontend** (`index.html`, `manifest.json`, `sw.js`, `icons/`): PWA installable on iOS/Android
- **Backend** (`api/analyze.js`): Vercel serverless function that holds the secret API key
- **Authentication**: simple shared password — protects against random people using your URL

## Deployment to Vercel

### 1. Push to GitHub

Create a new repo (e.g. `label-reader-ral`) and push everything in this folder.

### 2. Connect to Vercel

- https://vercel.com/new
- Import the repo
- Framework: **Other** (Vercel auto-detects)
- Don't deploy yet — first set environment variables ↓

### 3. Add environment variables

In Vercel project settings → Environment Variables, add:

| Name | Value |
|---|---|
| `ANTHROPIC_API_KEY` | Your `sk-ant-api03-...` key |
| `APP_PASSWORD` | The shared password for your team (e.g. `ral2026`) |

Add them to **Production**, **Preview**, and **Development** environments.

### 4. Deploy

Click **Deploy**. ~30 seconds later, you have a URL like `label-reader-ral.vercel.app`.

### 5. Use it

- Open the URL on your phone
- Enter the access code (`APP_PASSWORD`)
- Take a photo of a yellow tape label
- Form fills in ~3 seconds
- Edit if needed, save

## Files

- `index.html` — main app
- `api/analyze.js` — backend (calls Anthropic with your key)
- `manifest.json` — PWA manifest
- `sw.js` — service worker
- `icons/*.png` — PWA icons (orange triangle on navy)
- `vercel.json` — Vercel config (function timeout)
- `package.json` — Node project marker

## Cost

Each photo costs ~US$0.003 with Claude Haiku. US$5 of credit lasts ~1500 photos.

The cost-tracking shown in the app UI is a rough client-side counter. The accurate numbers are in your Anthropic console at `console.anthropic.com`.

## Security

- The Anthropic API key lives only in Vercel environment variables (never in git, never sent to clients).
- The `APP_PASSWORD` is a simple gate — not real authentication. It prevents random people who find the URL from using your credit, but anyone with the password can use it. Use a strong password if you're worried.
- All photos and saved entries stay in the user's browser localStorage. Nothing is sent to your server except the photo for OCR (and that's not stored — it goes straight to Anthropic and is discarded).

## Future improvements

- Real authentication (Vercel KV or Firebase Auth)
- Rate limiting per user
- Crop preview of low-confidence label regions
- Integration with Quick Survey app
