# Every Road a Toll Road

A static website making the case for turning every road into a toll road. It's time.

## Tech Stack

- **Framework**: [SvelteKit](https://svelte.dev/docs/kit) with TypeScript
- **Hosting**: [Cloudflare Pages](https://pages.cloudflare.com/)
- **CI/CD**: GitHub Actions (`.github/workflows/deploy.yml`)

## Development

```bash
npm install
npm run dev
```

The dev server runs at `http://localhost:5173`.

## Building

```bash
npm run build
npm run preview  # preview the production build locally
```

## Deployment

Deployment is automatic via GitHub Actions on push to `main`. The workflow:

1. Installs dependencies
2. Builds the site
3. Deploys to Cloudflare Pages using Wrangler

### Required GitHub Secrets

| Secret                   | Description                                |
| ------------------------ | ------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`   | Cloudflare API token with Pages edit perms |
| `CLOUDFLARE_ACCOUNT_ID`  | Your Cloudflare account ID                 |

### First-Time Setup

1. Create a Cloudflare Pages project named `everyroadatollroad` (or let the first deploy create it)
2. Generate a [Cloudflare API token](https://dash.cloudflare.com/profile/api-tokens) with `Cloudflare Pages:Edit` permission
3. Add both secrets to your GitHub repo under Settings > Secrets and variables > Actions
