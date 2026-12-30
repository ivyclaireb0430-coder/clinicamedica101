#!/usr/bin/env bash
# Install dependencies, apply database migrations and build. Used by setup-server.sh and update.sh.
set -euo pipefail
APP_DIR=/opt/clinic
ENV_FILE=/etc/clinic/clinic.env
cd "$APP_DIR"
run() { sudo -H -u clinic --preserve-env=PATH bash -c "set -a; source $ENV_FILE; set +a; $*"; }
run "npm ci --include=dev --no-audit --no-fund"
run "npx prisma migrate deploy"
# Build into .next-build so the running app keeps its own files in .next until the restart.
# (Building straight into .next made open pages fail with "Application error" during every update.)
rm -rf .next-build
# The running version's type files (.next/types) are also type-checked by the build (see tsconfig.json).
# They point at pages from the old version, so a removed or renamed page failed the build.
# The running app doesn't use them, so remove them first.
rm -rf .next/types
run "NEXT_DIST_DIR=.next-build npm run build"
# Swap the new build in. The caller restarts the service right after this.
rm -rf .next-old
if [[ -d .next ]]; then mv .next .next-old; fi
mv .next-build .next
