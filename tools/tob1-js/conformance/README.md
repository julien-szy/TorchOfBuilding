# TOB1 conformance set

Test cases for any reader or writer of TOB1 share codes (TorchOfBuilding, TLI Companion, tli-dps-calc, or a new
tool), in plain JSON so any language can run them. Written by `scripts/make-conformance.mjs`: codes are packed
with Node's zlib, not with this library.

## `share-codes.json`

`cases[]`: `{ id, description, code, expect, build | error, tags?, requireBuildField? }`

- `expect: "accept"`: the code must decode to `build`. **Compare parsed objects with deep equality, never code
  strings or JSON text:** correct encoders write different bytes, and key order and whitespace differ.
- `expect: "reject"`: the code must be refused. `error` is the reason this library gives; your tool only needs
  to refuse it, without crashing.
- `requireBuildField: "reject"`: a reader that refuses objects with none of `buildFields` (TorchOfBuilding after
  0.10.x) refuses this one too. Every other accepted case has a build field.
- `tags: ["permissive"]`: TorchOfBuilding 0.10.x opens it (Qt's `qUncompress` takes the length as a hint and
  ignores bytes after the stream), but the strict sample decoders of `share-code-format.md` refuse it. Accept
  these to open every code TorchOfBuilding opens.
- `tags: ["lenient"]`: `=` padding and the standard base64 alphabet. The spec's sample decoders accept them; a
  stricter reader may not.

What the set covers:

| Group | Cases |
|---|---|
| Spec and builds | the spec's example, the minimal build of build-format.md §15, an empty build, Unicode and a tool's own key, a wrapped code, a level 1 stream |
| Permissive | declared length too small / too large, trailing bytes, both together |
| Hostile | empty, no tag, other tag, lowercase tag, bad base64 characters and length, tag only, too short, a declared length of 4 GiB, a zlib bomb (16 KB → 16 MiB + 1), not zlib, raw deflate, truncated stream, bad checksum, bad JSON, bad UTF-8, JSON array / string / number / null |

`run.py` runs these cases against a Python decoder: `python conformance/run.py mymodule:decode`, where
`decode(code)` returns the build as a dict or raises to refuse. Without an argument it checks its own small
permissive decoder on stock zlib.

For writers: encode every accepted `build`, decode the result with your reader (or this library), and compare
objects.

## `slates.json`

Cells are `[column, row]`, 0-based, row 0 at the top. Compare cell lists as sets.

- `board.usableCells`: the 24 usable cells.
- `shapes`: base cells of each shape.
- `shapeCells[]`: `{shape, rotation, cell, flip}` → `cells`.
- `netherKing.anchors`, `netherKing.cases[]` (`divinity, source, rotation, brands` → `cells`),
  `netherKing.rotation[]` (`divinity, source, current` → `rotation`), `netherKing.baseIds`.
- `gameLog[]`: `{index, shapeId, direction}` → `cells` and TorchOfBuilding's `placement`. One placement per game
  shape and direction.

`source: "spec"` cases are the examples of TorchOfBuilding's `slate-placement.md`. `"derived"` cases follow its
rules but were not checked in TorchOfBuilding itself.

## Not included

TorchOfBuilding's two-loadout test build (`two_loadouts.json` and its code) is the best real-world case, but it
is TorchOfBuilding's file and is not redistributed here. Ask its developer for it, or use the copy you were sent.
