#!/usr/bin/env bash
# Generates the FoodienodMapExample Xcode project and links the local package.
# xcodegen leaves the package reference out of the product dependency, so the
# script adds it back after generation.
set -euo pipefail
cd "$(dirname "$0")"
xcodegen generate
python3 - <<'PY'
import pathlib
import re

project = pathlib.Path("FoodienodMapExample.xcodeproj/project.pbxproj")
text = project.read_text()
local = re.search(r'(\w+) /\* XCLocalSwiftPackageReference "\.\." \*/ = \{', text)
if not local:
    raise SystemExit("local package reference not found in generated project")
ref = local.group(1)
pattern = re.compile(
    r'(/\* FoodienodMap \*/ = \{\n\s*isa = XCSwiftPackageProductDependency;\n)(\s*productName = FoodienodMap;)'
)

def patch(match):
    if "package =" in match.group(0):
        return match.group(0)
    return match.group(1) + f'\t\t\tpackage = {ref} /* XCLocalSwiftPackageReference ".." */;\n' + match.group(2)

patched, count = pattern.subn(patch, text)
if count == 0:
    raise SystemExit("FoodienodMap product dependency not found")
project.write_text(patched)
print(f"patched FoodienodMap package reference {ref}")
PY
