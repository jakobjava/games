#!/usr/bin/env bash
# Hand a task file to the coding agent: opencode with Meta's Muse Ember 1.1 and
# nothing else. After the run, verifies that the session used no other model.
#
#   tools/ember.sh docs/tasks/001-single-page-app.md ["extra instructions"]
#   tools/ember.sh --continue <session-id> "follow-up instructions"
#   tools/ember.sh --verify .ember/<log>.jsonl   (report + model check only)
#
# The Meta API key is read from ~/.config/opencode-secrets/meta-api-key (never
# stored in this repo). Logs go to .ember/ (git-ignored).
set -euo pipefail
cd "$(dirname "$0")/.."

MODEL_PROVIDER=meta
MODEL_ID=muse-ember-1.1
KEY_FILE="$HOME/.config/opencode-secrets/meta-api-key"

# Ember 1.1 is free on Meta's API only through 2026-12-15 23:59 Pacific
# (2026-12-16 07:59 UTC). Stop an hour early: after that it is billed.
FREE_UNTIL_UTC='2026-12-16T07:00:00Z'
if (( $(date -u +%s) >= $(date -u -d "$FREE_UNTIL_UTC" +%s) )); then
  echo "Ember 1.1's free period on Meta's API is over (ends $FREE_UNTIL_UTC). Not running: it would be billed." >&2
  exit 3
fi

[[ -r $KEY_FILE ]] || { echo "missing $KEY_FILE" >&2; exit 1; }

session_args=()
verify_only=
if [[ ${1:-} == --verify ]]; then
  # Re-run only the report and the model check for an existing log.
  [[ -f ${2:-} ]] || { echo "usage: $0 --verify <log.jsonl>" >&2; exit 1; }
  verify_only=$2
elif [[ ${1:-} == --continue ]]; then
  [[ -n ${2:-} && -n ${3:-} ]] || { echo "usage: $0 --continue <session-id> \"message\"" >&2; exit 1; }
  session_args=(--session "$2")
  label="followup-$2"
  prompt="$3"
else
  task=${1:-}
  [[ -f $task ]] || { echo "usage: $0 <task-file> [\"extra instructions\"]" >&2; exit 1; }
  label=$(basename "$task" .md)
  prompt="Implement the task described in $task. First read AGENTS.md and every document the task lists, and follow AGENTS.md strictly. Finish with the report in the format AGENTS.md section 8 requires.${2:+ $2}"
fi

# An empty global config dir: only this repo's opencode.json applies (which pins
# every agent to Ember and denies every other provider).
config_dir=$(mktemp -d)
trap 'rm -rf "$config_dir"' EXIT
export OPENCODE_CONFIG_DIR=$config_dir
export META_MODEL_API_KEY
META_MODEL_API_KEY=$(<"$KEY_FILE")

mkdir -p .ember
if [[ -n $verify_only ]]; then
  log=$verify_only
else
  log=".ember/$(date +%Y%m%d-%H%M%S)-$label.jsonl"
  # Hard time limit for the agent itself (default 40 min), so nothing is left running.
  timeout --kill-after=30 "${EMBER_TIMEOUT:-2400}" opencode --standalone run --auto --archived \
    --model "$MODEL_PROVIDER/$MODEL_ID" --agent build --format json \
    "${session_args[@]}" "$prompt" > "$log" || echo "opencode exited with $?" >&2
fi

session=$(awk -F'"sessionID":"' 'NF > 1 { split($2, part, "\""); print part[1]; exit }' "$log")
[[ -n $session ]] || { echo "no session found in $log" >&2; exit 1; }

opencode --standalone session export "$session" > "$log.session.json" 2>/dev/null

python3 -I - "$log" "$log.session.json" "$MODEL_PROVIDER" "$MODEL_ID" <<'PY'
import json, sys
log_path, session_path, provider, model = sys.argv[1:]

texts, tokens_in, tokens_out = [], 0, 0
for line in open(log_path):
    try:
        event = json.loads(line)
    except ValueError:
        continue
    part = event.get('part', {})
    if event.get('type') == 'text':
        texts.append(part.get('text', ''))
    if event.get('type') == 'step_finish':
        tokens_in += part.get('tokens', {}).get('input', 0)
        tokens_out += part.get('tokens', {}).get('output', 0)

used = set()
def walk(node):
    if isinstance(node, dict):
        if 'providerID' in node:
            used.add((node.get('providerID'), node.get('id') or node.get('modelID')))
        for value in node.values():
            walk(value)
    elif isinstance(node, list):
        for value in node:
            walk(value)
walk(json.load(open(session_path)))

print(texts[-1] if texts else '(no text output)')
print(f'\n--- session: {log_path}')
print(f'--- tokens: {tokens_in} in, {tokens_out} out')
others = {u for u in used if u != (provider, model) and u[0] is not None}
if others:
    print(f'--- WARNING: other models used: {sorted(others)}')
    sys.exit(2)
print(f'--- models used: only {provider}/{model}')
PY
