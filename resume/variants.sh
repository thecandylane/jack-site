#!/bin/sh
# Builds every resume PDF the site serves from resume/clean.html. Variants only reorder (projects, skills, the
# leading FarmMind bullet) with job-radar's reorder.mjs, which refuses any change of words; edit wording in clean.html.
# Linked project names are picked by their opening tag, as reorder.mjs matches the start of the entry.
# Usage: resume/variants.sh
set -e
cd "$(dirname "$0")/.."
REORDER=${REORDER:-$HOME/Dev/code/job-radar/reorder.mjs}
tmp=$(mktemp -d)
: > "$tmp/none.md"
sh resume/build.sh resume/clean.html public/Jack_Schliewe_Resume.pdf
variant() { # name picks-json
  echo "$2" > "$tmp/$1.json"
  node "$REORDER" resume/clean.html "$tmp/none.md" "resume/_$1.html" "$tmp/$1.json"
  sh resume/build.sh "resume/_$1.html" "public/Jack_Schliewe_Resume_$1.pdf"
  rm "resume/_$1.html"
}
variant FullStack '{"projects":["<a href=\\"https://facing.lookit.space\\">Facing","<a href=\\"https://zero.lookit.space\\">Zero Daily","<a href=\\"https://ref.lookit.space\\">ref-radar","GuideOverride","agent-obf","Shai-Hulud"],"skills":["Languages","Frameworks","Cloud","App security","AI and agents"],"first":"harness"}'
variant AI '{"projects":["agent-obf","<a href=\\"https://ref.lookit.space\\">ref-radar","GuideOverride","<a href=\\"https://facing.lookit.space\\">Facing","<a href=\\"https://zero.lookit.space\\">Zero Daily","Shai-Hulud"],"skills":["AI and agents","Languages","Frameworks","App security","Cloud"],"first":"harness"}'
