#!/usr/bin/env bash
# Write NOTICE: every file of tfopt-vis that exists in kinopt-vis, with its status against the source tag.
#   scripts/make-notice.sh <path to kinopt-vis clone> <tag>
# Compares with `git show <tag>:<path>` so the clone's working tree does not matter.
set -euo pipefail
P=$1; T=$2; C=$(git -C "$P" rev-parse "$T^{commit}")
# the mechanical rename applied to every copied file (docs/design/MAPPING.md §1)
ren='s/kinopt-vis/tfopt-vis/g; s/KinOpt/TFOpt/g; s/kinopt/tfopt/g; s/Kinopt/Tfopt/g; s/kopt-/tfopt-/g; s/\bkov/tov/g; s/--kov-/--tov-/g; s/__KOV_/__TOV_/g'
{
cat <<HDR
tfopt-vis
Copyright (c) 2026, Abhinav Mishra. BSD 3-Clause License (see LICENSE).

This product includes code adapted from kinopt-vis (https://github.com/BioVisForge/kinopt-vis),
Copyright (c) 2026, Abhinav Mishra, licensed under the BSD 3-Clause License, reproduced below.
kinopt-vis itself adapts code from phoskintime-vis (https://github.com/BioVisForge/phoskintime-vis),
Copyright (c) 2026, BioVisForge, licensed under the BSD 3-Clause License, reproduced below; the files
kinopt-vis took from phoskintime-vis are listed in kinopt-vis's NOTICE at the tag below.

Source of every file listed: kinopt-vis $T = $C.
Regenerate with: scripts/make-notice.sh <kinopt-vis clone> $T

Status:
  copied    unchanged
  renamed   unchanged except the names KinOpt -> TFOpt, kinopt -> tfopt and the CSS/storage prefix kov -> tov
  adapted   changed for TFOpt bundles (see docs/design/MAPPING.md §1)

Files (same path in both repositories):
HDR
for f in $( (git ls-files; git ls-files --others --exclude-standard) | sort -u); do
  [ -f "$f" ] || continue
  git -C "$P" cat-file -e "$C:$f" 2>/dev/null || continue
  if git -C "$P" show "$C:$f" | cmp -s - "$f"; then s=copied
  elif git -C "$P" show "$C:$f" | sed -E "$ren" | cmp -s - "$f"; then s=renamed
  else s=adapted; fi
  printf "  %-8s %s\n" "$s" "$f"
done | grep -v -E ' (LICENSE|README.md|CONTRIBUTING.md|SECURITY.md|SUPPORT.md|CODE_OF_CONDUCT.md|CITATION.cff|\.gitignore|\.editorconfig|\.github/(CODEOWNERS|ISSUE_TEMPLATE/.*|PULL_REQUEST_TEMPLATE.md)|package(-lock)?\.json|NOTICE|docs/ROADMAP.md|contracts/.*)$'
cat <<'TAIL'

Also from kinopt-vis (and through it from phoskintime-vis): the PKV Sans font (src/assets/fonts/, SIL OFL 1.1,
see THIRD_PARTY.md), the export design, the UI stack and the design tokens.

kinopt-vis licence:

TAIL
git -C "$P" show "$C:LICENSE"
printf '\nphoskintime-vis licence:\n\n'
git -C "$P" show "$C:NOTICE" | sed -n '/^phoskintime-vis licence:/,$p' | tail -n +3
} > NOTICE
echo "NOTICE: $(grep -c '^  \(copied\|renamed\|adapted\) ' NOTICE) files"
