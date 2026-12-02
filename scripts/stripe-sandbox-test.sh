#!/usr/bin/env bash
# Opt-in test against a real Stripe sandbox (test mode): embedded checkout, card
# payment in a browser, webhooks through `stripe listen`, partial refund, 3-D
# Secure and a declined card. CI never runs it.
#
# Usage: [STRIPE_SANDBOX_ENV=<env-file>] scripts/stripe-sandbox-test.sh [vitest args, e.g. -t "3-D Secure"]
#   The env file defaults to ~/.config/stripe-nennbox/test.env and must
#   define STRIPE_SECRET_KEY (sk_test_...) and STRIPE_PUBLISHABLE_KEY (pk_test_...).
#   The keys are read into this process only; they are never printed or written anywhere.
# Needs: the Stripe CLI (STRIPE_CLI or ~/.local/bin/stripe), Docker (a throwaway Postgres),
#   Playwright's Chromium (`npx playwright install chromium`) and network access to stripe.com.
set -euo pipefail

root="$(git rev-parse --show-toplevel)"
cd "$root"
env_file="${STRIPE_SANDBOX_ENV:-$HOME/.config/stripe-nennbox/test.env}"
[ -r "$env_file" ] || { echo "stripe-sandbox: cannot read $env_file" >&2; exit 2; }
set -a
# shellcheck disable=SC1090
. "$env_file"
set +a
: "${STRIPE_SECRET_KEY:?STRIPE_SECRET_KEY missing in $env_file}"
: "${STRIPE_PUBLISHABLE_KEY:?STRIPE_PUBLISHABLE_KEY missing in $env_file}"
case "$STRIPE_SECRET_KEY" in sk_test_*) ;; *) echo "stripe-sandbox: refusing a non-test key" >&2; exit 2 ;; esac

docker_cmd=(docker)
docker info >/dev/null 2>&1 || docker_cmd=(sudo -n docker)
name="nb-stripe-sandbox-$$"
"${docker_cmd[@]}" run -d --rm --name "$name" \
  -e POSTGRES_USER=nennbox -e POSTGRES_PASSWORD=nennbox -e POSTGRES_DB=nennbox_test \
  -p 127.0.0.1::5432 postgres:16 >/dev/null
trap '"${docker_cmd[@]}" rm -f "$name" >/dev/null 2>&1 || true' EXIT
port="$("${docker_cmd[@]}" port "$name" 5432/tcp | head -1 | cut -d: -f2)"
until "${docker_cmd[@]}" exec "$name" pg_isready -U nennbox -d nennbox_test >/dev/null 2>&1; do sleep 1; done

export NENNBOX_TEST_DATABASE_URL="postgres://nennbox:nennbox@127.0.0.1:${port}/nennbox_test"
export DATABASE_URL="$NENNBOX_TEST_DATABASE_URL"
npx vitest run --no-file-parallelism packages/api/src/stripe-sandbox.integration.test.ts "$@"
