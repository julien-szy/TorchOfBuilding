# Changelog

## 0.1.0 (unreleased)

First version.

- `decode(code, options)` / `encode(build)` for TOB1 share codes. Reads as permissively as TorchOfBuilding
  0.10.x: whitespace dropped, the declared length only a hint, trailing bytes after the zlib stream ignored,
  `=` padding and the standard base64 alphabet accepted. Safe: 16 MiB cap checked before and during inflation
  (zlib bombs stop at the limit), Adler-32 checked, the result is always a JSON object; `requireBuildField`
  option. Never throws.
- Divinity slate placement from TorchOfBuilding's `slate-placement.md`: `shapeCells`, `onBoard`,
  `placementOf`, `slateCells`, Nether King (`netherKingCells`, `netherKingRotation`, `netherKingAnchors`),
  and the game log (`gameIndexCell`, `gameCells`, `fromGameLog`).
- TypeScript types for the build JSON of `build-format.md`, with unknown fields allowed.
- Conformance set in `conformance/` (32 share-code cases, slate cases) for any TOB1 implementation.
- ESM and CommonJS builds with type definitions; one dependency, fflate.
