# scattering at 400,440,...,700 nm. Dermis 43.6*(l/500)^-1.41 , epidermis 68.7*(l/500)^-1.161 (Jacques 2013, table 2: to be checked)
A=$(python3 -c "
for l in (400,430,460,500,540,580,620,660,700): print(round(68.7*(l/500)**-1.161,2),round(43.6*(l/500)**-1.41,2),end=' ')")
echo $A
N=400000
(OMP_NUM_THREADS=8 nice ./mc dry.bin $N 0.0075 1.4 0 $A 2>/dev/null &
OMP_NUM_THREADS=8 nice ./mc wet.bin $N 0.0075 1.4 1 $A 2>/dev/null & wait)
