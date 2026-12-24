#!/bin/sh
set -eu

python3 -m unittest discover -s python/tests -v
# The worked solution must win every game of a short batch, run as a student runs it.
out=$(python3 python/run_game.py python/solutions/exhaustive_search.py --trials 3)
printf '%s\n' "$out"
printf '%s\n' "$out" | grep -q '^3/3 games won'
