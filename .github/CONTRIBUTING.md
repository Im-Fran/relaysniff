# Contributing to relaysniff

## Ground rules

- **Checked IP addresses are never stored or logged.** No `console.*` in Worker code.
- **Only sources whose license allows redistribution**, each one attributed in `scripts/pipeline/notice.txt`.
- **Never publish an empty or unvalidated list.** A failing source keeps its last good version.
- **API v1 is stable.** Fields and categories are only added.
- **Few dependencies.** Prefer the platform and the standard library.

## Getting set up

Node 24 or newer and pnpm.

```bash
git clone https://github.com/Im-Fran/relaysniff.git
cd relaysniff
pnpm install
pnpm data   # downloads the sources and generates public/
pnpm dev
```

| Command | What it does |
| --- | --- |
| `pnpm test` | Unit tests |
| `pnpm typecheck` | Type check |
| `pnpm build && ./scripts/smoke.sh` | Build and check the Worker end to end (needs `pnpm data` first) |

CI runs the tests, the type check and the build.

## Where things live

`pages/` routes · `server/` Worker only · `shared/` pure code · `components/` React ·
`scripts/` data pipeline and release scripts · `tests/` · `overrides/` manual corrections.

The website is in English with a Spanish translation: any text you add goes in both (`shared/i18n.ts`, `components/docs/`).

## Branches and commits

Branch off `dev`, the default branch, as `<user>/<type>/<description>`. Commits follow
[Conventional Commits](https://www.conventionalcommits.org), in English and imperative:

```
feat(api): report the source of each category
fix(pipeline): reject a truncated exit list
```

`dev` only accepts pull requests with signed commits, merged with a merge commit.

## Opening a pull request

1. Make sure `pnpm test`, `pnpm typecheck` and `pnpm build` pass.
2. Open the PR against `dev` and fill in the template.
3. Keep it focused.

Security problems go through [SECURITY.md](SECURITY.md), never a public issue. Taking part means following the
[Code of Conduct](CODE_OF_CONDUCT.md).
