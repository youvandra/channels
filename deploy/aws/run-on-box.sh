#!/usr/bin/env bash
# Runs a local shell script on the box as root over SSM and prints its output.
#   deploy/aws/run-on-box.sh <instance-id> <script> [NAME=value ...]
# NAME=value pairs are exported before the script runs. Do not pass secrets this way:
# SSM keeps the command text in its history. Secrets go through put-secrets.sh.
set -euo pipefail

ID=$1 SCRIPT=$2
shift 2
export AWS_REGION=${AWS_REGION:-us-east-1} AWS_PAGER=""

exports=""
for kv in "$@"; do exports+="export $(printf '%q' "${kv%%=*}")=$(printf '%q' "${kv#*=}")"$'\n'; done
# AWS-RunShellScript runs its commands with sh (dash on Ubuntu), so hand the script to bash.
body=$(printf '%s%s\n' "$exports" "$(cat "$SCRIPT")" | base64 | tr -d '\n')
params=$(jq -n --arg s "echo $body | base64 -d | bash" '{commands: [$s], executionTimeout: ["3600"]}')

CMD=$(aws ssm send-command --instance-ids "$ID" --document-name AWS-RunShellScript \
  --comment "noyna: $(basename "$SCRIPT")" --parameters "$params" --timeout-seconds 600 \
  --query Command.CommandId --output text)
printf 'command %s on %s\n' "$CMD" "$ID" >&2

while :; do
  status=$(aws ssm get-command-invocation --command-id "$CMD" --instance-id "$ID" \
    --query Status --output text 2>/dev/null || echo Pending)
  case $status in Pending | InProgress | Delayed) sleep 5 ;; *) break ;; esac
done
aws ssm get-command-invocation --command-id "$CMD" --instance-id "$ID" \
  --query '[StandardOutputContent, StandardErrorContent]' --output text
printf 'status %s\n' "$status" >&2
[ "$status" = Success ]
