# Visora AI feasibility spike (not production)

Authorized scope: 2026-12-18; see `knowledge/02 - Requirements/AI Feasibility Assessment.md` and ADR-008. No cloud or application initialization.

## Execution plan
1. Pin MediaPipe Tasks Vision 1.4.0, official model card revision cfb66f449dc5cb9f8dada3d52174d4cdae1c9ef1, local Playwright Core 1.66.1. Check actual hashes/licenses and telemetry markers before inference. No install scripts or paid APIs. Keep external egress blocked for synthetic/authorized test inputs; do not modify vendor code or consider CSP proof of vendor terms compliance.
2. Use a loopback-only, allowlisted static server; no upload endpoint. Test still image decode, bounds, signature, EXIF, blur/exposure, multiple faces, partial cover and no face. Report occlusion gaps honestly. CPU first; GPU requested only as comparison. Use actual Chrome/Edge executables. Capture sanitized network, storage, performance, errors and retry, idle >=150s, close and offline (inference after load). Never persist points, pixels or per-person conclusions in reports.
3. Separate TypeScript pure algorithm checks for face shape/color/recommendations. Synthetic ground truth is for math/logic only; no accuracy claim without reviewer holdout, calibrated captures and consent.
4. Evaluate current provider terms/limits without deployment; use real artifact sizes. Document eight user tests and distinguish prior FT numbering. No stack finalization. Stop at phase gate.

## Fixture provenance
`fixtures/astronaut.png`: scikit-image v0.25.2 `skimage/data/astronaut.png`, public-domain dataset fixture per https://scikit-image.org/docs/stable/api/skimage.data.html (`astronaut`); original NASA image, https://www.nasa.gov/nasa-brand-center/images-and-media/. Used only as non-commercial technical detection/quality fixture, not a style evaluation, endorsement, identification test, or app asset. Browser-generated crop, blur, darkening, duplication, occlusion and EXIF rotation variants are local transient transformations. See https://raw.githubusercontent.com/scikit-image/scikit-image/v0.25.2/skimage/data/astronaut.png. No private or participant photos.

## Run
- `npm ci --ignore-scripts --no-audit --no-fund --cache=./.npm-cache` (if reinstalling; requires network for packages only)
- `npm run serve` (loopback port 8765; open http://127.0.0.1:8765/)
- `npm run browser` (fresh and warm desktop runs + 155 s idle, starts its own loopback server; writes `evidence/browser-results.json`; exit 0 means the harness ran, not that all photo cases passed)
- `MODULE_CHECK=1 npm run browser` (Chrome/Edge algorithm wiring and preference fallback, separate `evidence/module-integration.json`; Node experimental type strip only)
- `npm run verify` (20 algorithm tests; Node v26.7.0 verified; not a TypeScript typecheck)
- `node artifact-audit.mjs` and `node summarize.mjs` (hash and measure actual files; validate/count full browser evidence)

Use the page with authorized fixture images only; do not use for professional/production analysis. The runtime has vendor telemetry; this is a bounded lab with CSP, not a compliant production SDK configuration. Evidence under `evidence/` excludes images and point coordinates.
