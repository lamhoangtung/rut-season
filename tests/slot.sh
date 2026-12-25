#!/bin/bash
# slot.sh [-w weight] <command...>: runs a command when the computer has room. Three browser-sized jobs at a time, for everybody.
# A Blender build takes two of the four (-w 2). Everything that starts a browser or Blender goes through this.
w=1; [ "$1" = "-w" ] && { w=$2; shift 2; }
D=/tmp/elk-slots; mkdir -p $D; fds=()
exec 8>$D/queue; [ $w -gt 1 ] && flock 8   # heavy jobs collect their slots one job at a time
while [ ${#fds[@]} -lt $w ]; do
  for i in 1 2 3; do
    [ ${#fds[@]} -ge $w ] && break; [[ " ${held[*]} " == *" $i "* ]] && continue
    exec {fd}>$D/s$i; if flock -n $fd; then fds+=($fd); held+=($i); else exec {fd}>&-; fi
  done
  [ ${#fds[@]} -lt $w ] && sleep 0.5
done
[ $w -gt 1 ] && flock -u 8
taskset -c 0-3 nice -n 12 "$@" 8>&-   # software drawing stays on half of the processors, the simulations keep the rest
