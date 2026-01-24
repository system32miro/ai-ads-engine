# Contributing

Thanks for contributing. This repo is a `pnpm` + Turborepo monorepo.

## Setup

Prereqs:
- Node.js >= 20
- `pnpm`
- Docker (recommended for Postgres/Redis)

```bash
pnpm install
docker compose up -d
cp .env.example .env
pnpm build
```

## Development

- Build all packages/apps: `pnpm build`
- Type-check: `pnpm typecheck`
- Lint: `pnpm lint`

Run services (after `pnpm build`):

- `pnpm -C apps/ads-api start`
- `pnpm -C apps/llm-gateway start`
- `pnpm -C apps/ads-worker start`
- `pnpm -C apps/demo-web dev`

## Tests (smoke-level)

Before opening a PR, run:

```bash
pnpm build
pnpm -C apps/ads-api smoke
pnpm -C apps/ads-api offers:smoke
pnpm -C apps/llm-gateway smoke
pnpm -C packages/sdk smoke
pnpm -C packages/react smoke
pnpm -C apps/ads-worker smoke
```

## API contracts

`packages/contracts` (Zod) is the source of truth for payload shapes. If you change an API, update contracts first, then update the services/SDK.

## Pull requests

Please include:

- What changed and why
- Any contract changes (link to `packages/contracts`)
- How you tested (commands)

## Commit messages

Use short, scoped subjects:

- `ads-api: ...`
- `llm-gateway: ...`
- `sdk: ...`
- `docs: ...`

