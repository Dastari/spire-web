cd "$(dirname "$0")"; P="nice env/bin/python"; rm -f out/ca.log
$P scripts/chest.py > out/chest.log 2>&1; $P tailor/under.py > out/un.log 2>&1
$P scripts/pack.py > out/pack.log 2>&1 & $P tailor/packup.py > out/pk.log 2>&1 & $P tailor/upu.py & $P tailor/upc.py & wait
(cat out/chest.log; tail -1 out/un.log; tail -1 out/pack.log; grep apoth out/pk.log; echo fin) > out/ca.log 2>&1
