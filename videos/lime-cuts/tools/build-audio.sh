#!/bin/sh
# Build the ASMR track from the shared plan: cue list -> layered mix -> -14 LUFS master.
# usage (from the project folder): sh tools/build-audio.sh
set -e
node tools/events.mjs short > assets/audio/events-short.json
python tools/mix.py assets/audio/events-short.json 26 assets/audio/mix-raw.wav
sh tools/master.sh assets/audio/mix-raw.wav assets/audio/mix.wav
