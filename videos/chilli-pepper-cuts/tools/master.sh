#!/bin/sh
# master.sh in.wav out.wav : limiter + two-pass loudnorm to -14 LUFS / -1.5 dBTP
set -e
ffmpeg -v error -y -threads 2 -i "$1" -af "volume=5.5dB,alimiter=limit=0.70:attack=1:release=60:level=false" -ar 48000 _lim.wav
M=$(ffmpeg -hide_banner -i _lim.wav -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | grep -A12 '^{' | tr -d '\n\t ' | sed 's/}.*/}/')
II=$(echo "$M" | python -c "import sys,json;d=json.load(sys.stdin);print(f\"measured_I={d['input_i']}:measured_TP={d['input_tp']}:measured_LRA={d['input_lra']}:measured_thresh={d['input_thresh']}:offset={d['target_offset']}\")")
ffmpeg -v error -y -i _lim.wav -af "loudnorm=I=-14:TP=-1.5:LRA=11:$II:linear=true,aresample=48000" -c:a pcm_s16le "$2"
rm -f _lim.wav
ffmpeg -hide_banner -i "$2" -af ebur128=peak=true -f null - 2>&1 | grep -E "^\s+(I:|Peak:)"
