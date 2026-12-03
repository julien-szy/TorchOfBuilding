#!/usr/bin/env python3
"""Run the TOB1 share-code conformance set against any Python decoder.

    python conformance/run.py                 # checks the small permissive decoder below (stock zlib)
    python conformance/run.py mymodule:decode # checks your own: decode(code) returns a dict, or raises to refuse

Accepted cases are compared as parsed objects, never as code strings. Cases tagged "permissive" are the ones
TorchOfBuilding 0.10.x opens and the strict sample decoders of share-code-format.md refuse; they are reported
separately so a strict reader can see exactly where it differs.
"""
import base64
import importlib
import json
import pathlib
import struct
import sys
import zlib

TAG = "TOB1:"
MAX_JSON = 16 * 1024 * 1024


def decode(code: str) -> dict:
    """A permissive decoder: the declared length is a hint, bytes after the zlib stream are ignored."""
    code = "".join(code.split())
    if not code.startswith(TAG):
        raise ValueError("not-tob1")
    body = code[len(TAG):].rstrip("=").replace("+", "-").replace("/", "_")
    if len(body) % 4 == 1 or any(c not in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_" for c in body):
        raise ValueError("bad-base64")
    raw = base64.urlsafe_b64decode(body + "=" * (-len(body) % 4))
    if len(raw) < 5:
        raise ValueError("too-short")
    (size,) = struct.unpack(">I", raw[:4])
    if size > MAX_JSON:
        raise ValueError("too-large")
    d = zlib.decompressobj()
    try:
        text = d.decompress(raw[4:], MAX_JSON + 1)
    except zlib.error:
        raise ValueError("bad-zlib")
    if len(text) > MAX_JSON:
        raise ValueError("too-large")
    if not d.eof:
        raise ValueError("bad-zlib")
    try:
        build = json.loads(text.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        raise ValueError("bad-json")
    if not isinstance(build, dict):
        raise ValueError("not-object")
    return build


def main() -> int:
    fn = decode
    if len(sys.argv) > 1:
        mod, _, name = sys.argv[1].partition(":")
        fn = getattr(importlib.import_module(mod), name or "decode")
    cases = json.loads((pathlib.Path(__file__).parent / "share-codes.json").read_text("utf-8"))["cases"]
    failed = []
    for c in cases:
        try:
            got, err = fn(c["code"]), None
        except Exception as e:  # a refusal
            got, err = None, e
        if c["expect"] == "accept":
            ok = err is None and got == c["build"]
        else:
            ok = err is not None
        if not ok:
            failed.append(c)
        mark = "ok  " if ok else "FAIL"
        tags = f" [{', '.join(c['tags'])}]" if c.get("tags") else ""
        print(f"{mark} {c['expect']:6} {c['id']}{tags}" + ("" if ok else f"  ({err or 'accepted'})"))
    print(f"\n{len(cases) - len(failed)}/{len(cases)} passed")
    if failed and all("permissive" in c.get("tags", []) or "lenient" in c.get("tags", []) for c in failed):
        print("Only permissive/lenient cases failed: a strict reader, but it refuses codes TorchOfBuilding opens.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
