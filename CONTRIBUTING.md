# Contributing

Issues and pull requests are welcome.

## Development

1. Install dependencies with `npm ci`.
2. Run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` before submitting changes.
3. Keep the same-file persistence contract intact: decision data belongs in the note-local `decision-blocks` fence.
4. Avoid changing release metadata or packaging behavior without updating the related docs and workflows.

## Release notes

- `package.json` remains `private: true` to avoid accidental npm publication.
- Use `npm version <x.y.z>` so `manifest.json` and `versions.json` stay synchronized.
