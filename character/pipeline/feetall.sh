cd "$(dirname "$0")"; P="nice env/bin/python"; rm -f out/fa.log
[ -z "$1" ] && { $P scripts/feet.py > out/feet.log 2>&1; $P scripts/cut.py > out/cut.log 2>&1; }
[ "$1" = clothes ] || $P scripts/pack.py > out/pack.log 2>&1 & $P tailor/packup.py > out/pk.log 2>&1 & wait
(tail -n 5 out/feet.log | cut -c1-300; tail -n 2 out/cut.log; tail -n 1 out/pack.log; tail -n 2 out/pk.log|cut -c1-100; echo fin) > out/fa.log 2>&1
