#!/bin/bash
# all.sh [jobs] [name pattern]: every check that needs no browser, <jobs> at a time (default 4). Run `npm install` in this folder first.
# One file per check in ../out/f. Its last line is "rc <code> <seconds>"; rc 0 means it passed. Example: ./all.sh 4 '^(gait|hunt|roam)\|'
cd "$(dirname "$0")"; j=${1:-4}; pat=${2:-.}; O=../out/f; mkdir -p $O; export O
list() { cat <<'L'
gait|three|gait.mjs
motion|three|motion.mjs
hz|three|hz.mjs
snap|three|snap.mjs
rigcheck|three|rigcheck.mjs
falls|fight|falls.mjs
lies|three|lies.mjs
limp|three|limp.mjs
jolt|three|jolt.mjs
fightsim|sim|fight-sim.mjs
clash|fight|clash.mjs
herdwalk|sim|herd-cars.mjs all 1
harem|herd|harem.mjs herd 1
bond|herd|bond.mjs
held1|sim|held.mjs 1 touch
held2|sim|held.mjs 1 film
courtp|herd|court.mjs patient 1
courtr|herd|court.mjs rude 1
june|herd|june.mjs
hush|sim|hush.mjs
relock|sim|relock.mjs
pad|sim|pad.mjs
saverest|sim|save.mjs rest
savesteps|sim|save.mjs steps
guests|sim|guests.mjs 60 3
hunt|herd|hunt-sim.mjs 1 1 2 player
grazesim|herd|graze-sim.mjs 3 1
smallsim|herd|small-sim.mjs 3 1
bisonblow|herd|bison-blow.mjs
carclip|fight|trafficclip.mjs suv
shove|fight|shove.mjs pickup
traffic|three|trafficsim.mjs 5 1
camcar|sim|camcar.mjs walk
pace|sim|pace.mjs
feedmeal|sim|feed.mjs near
feedall|sim|feed.mjs all
dyingme|sim|dying.mjs me 8 5
dyingbull|sim|dying.mjs bull 8 5
dyingcow|sim|dying.mjs cow 8 5
sound|sim|sound.mjs table
L
for c in frost voice mud young first harem fog scar king snow june; do echo "s_$c|G|season.mjs $c play 7"; done
for c in young first scar king; do echo "f_$c|G|season.mjs $c fail 3"; done
echo "roam|G|season.mjs free play 4"; }
one() { IFS='|' read -r n h a <<< "$1"; t=$(date +%s); g=; [ "$h" = G ] && { h=sim; g=1; }
  [ "$n" = falls ] && unset W; GUESTS=$g timeout 900 node --no-warnings --import ./$h-hook.mjs $a > $O/$n.txt 2>&1; echo "rc $? $(( $(date +%s) - t )) s" >> $O/$n.txt; }
export -f one; list | grep -E "$pat" | xargs -P $j -d '\n' -I{} bash -c 'one "$1"' _ {}
grep -L '^rc 0 ' $O/*.txt | sed 's/^/not passed: /'
