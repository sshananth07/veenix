#!/usr/bin/env bash
# Vercel "Ignored Build Step": exit 0 skips the build, 1 builds. Build only production (main); skip previews,
# which would run unmerged code against the one production database. A script, because the step may run without a shell.
[ "$VERCEL_ENV" != production ]
