#!/usr/bin/env bash
# Create a new game from the template and add it to the home page.
#   ./new-game.sh drawing-game "Doodle Disaster"
set -euo pipefail
cd "$(dirname "$0")"

folder=${1:-}
title=${2:-$folder}

if [[ ! $folder =~ ^[a-z0-9][a-z0-9-]*$ ]]; then
  echo "usage: ./new-game.sh <folder-name> [\"Title\"]   (folder: lowercase letters, digits, dashes)" >&2
  exit 1
fi
if [[ -e $folder ]]; then
  echo "$folder already exists" >&2
  exit 1
fi

cp -r template "$folder"
TITLE="$title" perl -pi -e 's{<title>.*</title>}{<title>$ENV{TITLE}</title>}' "$folder/index.html"
FOLDER="$folder" TITLE="$title" perl -pi -e \
  's{^(\s*)<!-- games:end -->}{$1<li><a href="$ENV{FOLDER}/">$ENV{TITLE}</a></li>\n$1<!-- games:end -->}' index.html

echo "Created $folder/ and added \"$title\" to index.html"
