import numpy as np
HEEL=.062
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def heel(y,z): return -HEEL*sm(-.015,.095,z)*(1-sm(.05,.17,y))
SHORT=.17
ahead=lambda y,z: -SHORT*np.clip(z+.053,0,None)*(1-sm(.08,.17,y))
