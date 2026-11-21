#!/bin/bash
# Gojo vs Sukuna manga-edit builder (original manga-styled panels + synthesized phonk/trap beat).
# Usage: ./build.sh -> out/gojo-vs-sukuna-edit.mp4 (1920x1080, 30fps, 21s, YouTube-ready)
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p out tmp assets/panels

python3 make_panels.py

# Punch-zoom + camera shake + manga grain + vignette + 2.35:1 bars + impact flash cuts
SHAKE="scale=2160:1252,crop=1920:1080:x='(in_w-out_w)/2+12*sin(2*PI*9*t)+28*exp(-7*t)*cos(2*PI*17*t)':y='(in_h-out_h)/2+10*cos(2*PI*11*t)+22*exp(-7*t)*sin(2*PI*19*t)'"
GRADE="noise=alls=9:allf=t,vignette=PI/4.5,drawbox=y=0:w=iw:h=86:c=black:t=fill,drawbox=y=ih-86:w=iw:h=86:c=black:t=fill,format=yuv420p"

scene() { # $1=png $2=dur $3=in_color $4=out_color $5=out_mp4
  local fade_out
  fade_out=$(python3 -c "print($2-0.08)")
  ffmpeg -hide_banner -loglevel error -y -loop 1 -t "$2" -r 30 -i "assets/panels/$1" \
    -vf "${SHAKE},${GRADE},fade=t=in:st=0:d=0.08:color=$3,fade=t=out:st=${fade_out}:d=0.08:color=$4,setsar=1" \
    -an -c:v libx264 -preset veryfast -crf 16 -pix_fmt yuv420p "tmp/$5"
}

scene p1.png 2.5 black white s1.mp4
scene p2.png 3.5 white white s2.mp4
scene p3.png 3.5 white white s3.mp4
scene p4.png 3.5 white white s4.mp4
scene p5.png 4.0 white white s5.mp4
scene p6.png 4.0 white black s6.mp4

# Original 140 BPM beat (21s): kick + sub-808 + Fifth drone + hi-hat + snare + impact drops
ffmpeg -hide_banner -loglevel error -y \
  -i tmp/s1.mp4 -i tmp/s2.mp4 -i tmp/s3.mp4 -i tmp/s4.mp4 -i tmp/s5.mp4 -i tmp/s6.mp4 \
  -f lavfi -i "aevalsrc='0.75*sin(2*PI*55*t)*exp(-13*mod(t,0.428571))+0.35*sin(2*PI*55*t)+0.18*sin(2*PI*82.5*t)+0.22*(random(0)-0.5)*exp(-24*mod(t+0.428571,0.857143))+0.10*(random(1)-0.5)*exp(-35*mod(t,0.214285))':s=48000:d=21" \
  -filter_complex "[0:v][1:v][2:v][3:v][4:v][5:v]concat=n=6:v=1:a=0[v];[6:a]afade=t=in:st=0:d=0.3,afade=t=out:st=19.8:d=1.2,alimiter=limit=0.92[a]" \
  -map "[v]" -map "[a]" -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p -c:a aac -b:a 192k -ar 48000 -movflags +faststart -shortest \
  out/gojo-vs-sukuna-edit.mp4

rm -rf tmp
echo "DONE: out/gojo-vs-sukuna-edit.mp4"
