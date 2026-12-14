#!/bin/sh
set -eu

python3 -m unittest discover -s python/tests -v
python3 python/run_game.py python/solutions/exhaustive_search.py --trials 3
