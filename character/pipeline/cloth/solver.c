/* One step of the live cloth, the same as sub() in js/cloth.js, four threads at
   a time. Built by build.sh into js/solver.js. Nothing here allocates: the
   script fills the arrays below through the module's memory. */
#include <wasm_simd128.h>
#define MOST 4096   /* points */
#define BLOCKS 6144 /* fours of threads */
#define LIES 6144   /* points that lie on another layer */
#define OUT(name) __attribute__((export_name(name)))
#define SQRT __builtin_sqrtf
#define MIN(a, b) ((a) < (b) ? (a) : (b))
#define MAX(a, b) ((a) > (b) ? (a) : (b))
static float p[MOST * 3 + 4], was[MOST * 3 + 4], goal[MOST * 3 + 4], next[MOST * 3 + 4], X0[MOST * 3 + 4], away[MOST * 2], tug[MOST], mass[MOST], reach[MOST], down_[MOST], weight[MOST * 4], M[88 * 12];
static unsigned char bone[MOST * 4];
static unsigned short top[MOST];
static int over[MOST];
typedef struct { unsigned short i[4], j[4]; float L[4], hard[4], soft[4], wi[4], wj[4]; } Four;
static Four four[BLOCKS];
static int LI[LIES * 4];
static float LF[LIES * 6];
typedef struct { float a[3], b[3], ra, rb, leg, sure; } Limb;
static Limb limb[32];
static int net[16 * 2];
static float box[16][6];
static float o[32]; /* h hh fall damp fast wx wy turning RX RY W AX AY AW time - mx my dead steep air creep */
static int c[8];    /* points, fours, lies, limbs, nets, rounds */
OUT("at") int at(int k) {
  switch (k) { case 0: return (int)p; case 1: return (int)was; case 2: return (int)goal; case 3: return (int)next; case 4: return (int)X0; case 5: return (int)tug; case 6: return (int)mass; case 7: return (int)reach; case 8: return (int)down_; case 9: return (int)weight; case 10: return (int)M; case 11: return (int)bone; case 12: return (int)top; case 13: return (int)over; case 14: return (int)four; case 15: return (int)LI; case 16: return (int)LF; case 17: return (int)limb; case 18: return (int)net; case 19: return (int)o; case 20: return (int)c; case 21: return (int)away; }
  return 0;
}
static float sine(float x) { x *= .15915494f; x -= __builtin_floorf(x + .5f); float y = 8 * x - 16 * x * __builtin_fabsf(x); return y * (.775f + .225f * __builtin_fabsf(y)); }
/* where the bones alone would carry every point */
OUT("aim") void aim(void) {
  for (int i = 0; i < c[0]; i++) {
    v128_t v = wasm_f32x4_splat(0), r0 = v, r1 = v, r2 = v;
    for (int k = 0; k < 4; k++) { float w = weight[i * 4 + k]; if (w == 0) continue; const float *m = M + bone[i * 4 + k] * 12; v128_t W = wasm_f32x4_splat(w); r0 = wasm_f32x4_add(r0, wasm_f32x4_mul(W, wasm_v128_load(m))); r1 = wasm_f32x4_add(r1, wasm_f32x4_mul(W, wasm_v128_load(m + 4))); r2 = wasm_f32x4_add(r2, wasm_f32x4_mul(W, wasm_v128_load(m + 8))); }
    const float *q = X0 + i * 3; v128_t a = wasm_f32x4_make(q[0], q[1], q[2], 1);
    r0 = wasm_f32x4_mul(r0, a); r1 = wasm_f32x4_mul(r1, a); r2 = wasm_f32x4_mul(r2, a);
    #define SUM(r) (wasm_f32x4_extract_lane(r, 0) + wasm_f32x4_extract_lane(r, 1) + wasm_f32x4_extract_lane(r, 2) + wasm_f32x4_extract_lane(r, 3))
    next[i * 3] = SUM(r0); next[i * 3 + 1] = SUM(r1); next[i * 3 + 2] = SUM(r2);
  }
}
/* the goals go on by this share of what is left, and which way is out for every point */
OUT("lead") void lead(float s) {
  int n = c[0]; for (int i = 0; i < n * 3; i++) goal[i] += (next[i] - goal[i]) * s;
  for (int i = 0; i < n; i++) { float x = goal[i * 3] - o[16], y = goal[i * 3 + 1] - o[17], l = SQRT(x * x + y * y); if (l == 0) l = 1; away[i * 2] = x / l; away[i * 2 + 1] = y / l; }
}
OUT("move") void move(void) {
  const float h = o[0], hh = o[1], fall = o[2] * .8f, damp = o[3], fast = o[4], wx = o[5], wy = o[6], RX = o[8], RY = o[9], W = o[10], AX = o[11], AY = o[12], AW = o[13], time = o[14], AIR = o[20], creep = o[21]; const int wind = wx != 0 || wy != 0, turning = o[7] != 0;
  for (int i = 0, k = 0; i < c[0]; i++, k += 3) {
    if (mass[i] == 0) { p[k] = goal[k]; p[k + 1] = goal[k + 1]; p[k + 2] = goal[k + 2]; continue; }
    float gust = wind ? (.5f + .5f * sine(time * 2.1f + p[k] * 7 + p[k + 1] * 5) * sine(time * 3.7f + p[k + 2] * 6)) * hh : 0;
    float vx = (p[k] - was[k]) * damp, vy = (p[k + 1] - was[k + 1]) * damp, vz = (p[k + 2] - was[k + 2]) * damp, x = p[k], y = p[k + 1]; was[k] = x; was[k + 1] = y; was[k + 2] = p[k + 2];
    float v = SQRT(vx * vx + vy * vy + vz * vz), lag = v > fast ? fast / v : 1; p[k] += vx * lag + wx * gust; p[k + 1] += vy * lag + wy * gust; p[k + 2] += vz * lag + fall;
    if (turning) { float ux = vx / h, uy = vy / h; p[k] += (W * W * x + AW * y + 2 * W * uy - AX - AIR * (RX - W * y)) * hh; p[k + 1] += (W * W * y - AW * x - 2 * W * ux - AY - AIR * (RY + W * x)) * hh; }
    float s = tug[i], dx = (goal[k] - p[k]) * s, dy = (goal[k + 1] - p[k + 1]) * s, dz = (goal[k + 2] - p[k + 2]) * s; p[k] += dx; p[k + 1] += dy; p[k + 2] += dz; was[k] += dx * creep; was[k + 1] += dy * creep; was[k + 2] += dz * creep; /* back into shape without a spring's rebound */
  }
}
static inline void threads(void) {
  const v128_t tiny = wasm_f32x4_splat(1e-12f), zero = wasm_f32x4_splat(0);
  for (const Four *f = four, *end = four + c[1]; f < end; f++) {
    float *a[4], *b[4]; v128_t A[4], B[4];
    for (int k = 0; k < 4; k++) { a[k] = p + f->i[k]; b[k] = p + f->j[k]; A[k] = wasm_v128_load(a[k]); B[k] = wasm_v128_load(b[k]); }
    v128_t d0 = wasm_f32x4_sub(B[0], A[0]), d1 = wasm_f32x4_sub(B[1], A[1]), d2 = wasm_f32x4_sub(B[2], A[2]), d3 = wasm_f32x4_sub(B[3], A[3]);
    v128_t t0 = wasm_i32x4_shuffle(d0, d1, 0, 4, 1, 5), t1 = wasm_i32x4_shuffle(d2, d3, 0, 4, 1, 5), t2 = wasm_i32x4_shuffle(d0, d1, 2, 6, 3, 7), t3 = wasm_i32x4_shuffle(d2, d3, 2, 6, 3, 7);
    v128_t x = wasm_i64x2_shuffle(t0, t1, 0, 2), y = wasm_i64x2_shuffle(t0, t1, 1, 3), z = wasm_i64x2_shuffle(t2, t3, 0, 2);
    v128_t l = wasm_f32x4_sqrt(wasm_f32x4_add(wasm_f32x4_add(wasm_f32x4_mul(x, x), wasm_f32x4_mul(y, y)), wasm_f32x4_add(wasm_f32x4_mul(z, z), tiny))), d = wasm_f32x4_sub(l, wasm_v128_load(f->L));
    v128_t s = wasm_f32x4_div(wasm_f32x4_mul(wasm_v128_bitselect(wasm_v128_load(f->hard), wasm_v128_load(f->soft), wasm_f32x4_gt(d, zero)), d), l), si = wasm_f32x4_mul(s, wasm_v128_load(f->wi)), sj = wasm_f32x4_mul(s, wasm_v128_load(f->wj));
    #define PUT(k, D) { v128_t u = wasm_f32x4_add(A[k], wasm_f32x4_mul(D, wasm_i32x4_shuffle(si, si, k, k, k, k))), w = wasm_f32x4_sub(B[k], wasm_f32x4_mul(D, wasm_i32x4_shuffle(sj, sj, k, k, k, k))); wasm_v128_store64_lane(a[k], u, 0); wasm_v128_store32_lane(a[k] + 2, u, 2); wasm_v128_store64_lane(b[k], w, 0); wasm_v128_store32_lane(b[k] + 2, w, 2); }
    PUT(0, d0) PUT(1, d1) PUT(2, d2) PUT(3, d3)
  }
}
static void legs(void) { /* thighs and shins: every point stays on its own side of them, however fast they pass */
  const float dead = o[18];
  for (int g = 0; g < c[3]; g++) {
    const Limb *q = limb + g; if (q->leg == 0) continue; const float ax = q->a[0], ay = q->a[1], az = q->a[2], dx = q->b[0] - ax, dy = q->b[1] - ay, dz = q->b[2] - az, k_ = 1 / (dx * dx + dy * dy + dz * dz), z0 = MIN(az, q->b[2]) - .02f, top = MAX(az, q->b[2]), z1 = top + .04f, ra = q->ra, rd = q->rb - q->ra; const int steep = __builtin_fabsf(dz) * SQRT(k_) > .5f;
    for (int i = 0, k = 0; i < c[0]; i++, k += 3) {
      const float pz = p[k + 2]; if (pz < z0 || pz > z1 || mass[i] == 0) continue;
      const float px = p[k], py = p[k + 1]; float t = steep ? (pz - az) / dz : ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) * k_; t = MAX(0, MIN(1, t));
      const float e = MAX(0, pz - top) * 25, r = (ra + rd * t) * (1 - .3f * e * e), x = px - ax - dx * t, y = py - ay - dy * t, ox = away[i * 2], oy = away[i * 2 + 1], side = x * oy - y * ox; if (side >= r || side <= -r) continue;
      const float s = SQRT(r * r - side * side) - x * ox - y * oy; if (s <= 0) continue; const float m = MIN(s, .03f); p[k] += ox * m; p[k + 1] += oy * m; was[k] += ox * m * dead; was[k + 1] += oy * m * dead;
    }
  }
}
static void hands(void) { /* feet, arms, hands: whole layers they cannot touch are left out */
  const float dead = o[18], mx = o[16], my = o[17];
  for (int q = 0; q < c[4]; q++) {
    v128_t lo = wasm_f32x4_splat(1e9f), hi = wasm_f32x4_splat(-1e9f); for (int i = net[q * 2] * 3, e = i + net[q * 2 + 1] * 3; i < e; i += 3) { v128_t v = wasm_v128_load(p + i); lo = wasm_f32x4_pmin(lo, v); hi = wasm_f32x4_pmax(hi, v); }
    box[q][0] = wasm_f32x4_extract_lane(lo, 0); box[q][1] = wasm_f32x4_extract_lane(lo, 1); box[q][2] = wasm_f32x4_extract_lane(lo, 2); box[q][3] = wasm_f32x4_extract_lane(hi, 0); box[q][4] = wasm_f32x4_extract_lane(hi, 1); box[q][5] = wasm_f32x4_extract_lane(hi, 2);
  }
  for (int g = 0; g < c[3]; g++) {
    const Limb *q = limb + g; if (q->leg != 0) continue; const float ax = q->a[0], ay = q->a[1], az = q->a[2], dx = q->b[0] - ax, dy = q->b[1] - ay, dz = q->b[2] - az, k_ = 1 / (dx * dx + dy * dy + dz * dz), big = MAX(q->ra, q->rb), x0 = MIN(ax, q->b[0]) - big, x1 = MAX(ax, q->b[0]) + big, y0 = MIN(ay, q->b[1]) - big, y1 = MAX(ay, q->b[1]) + big, z0 = MIN(az, q->b[2]) - big, z1 = MAX(az, q->b[2]) + big;
    for (int w = 0; w < c[4]; w++) {
      const float *u = box[w]; if (u[0] > x1 || u[3] < x0 || u[1] > y1 || u[4] < y0 || u[2] > z1 || u[5] < z0) continue;
      for (int i = net[w * 2], e = i + net[w * 2 + 1], k = i * 3; i < e; i++, k += 3) {
        const float px = p[k], py = p[k + 1], pz = p[k + 2]; if (px < x0 || px > x1 || py < y0 || py > y1 || pz < z0 || pz > z1 || mass[i] == 0) continue;
        float t = ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) * k_; t = MAX(0, MIN(1, t)); const float r = q->ra + (q->rb - q->ra) * t, cx = ax + dx * t, cy = ay + dy * t, cz = az + dz * t, ux = px - cx, uy = py - cy, uz = pz - cz, l = SQRT(ux * ux + uy * uy + uz * uz); if (l >= r) continue;
        if (q->sure != 0) { const float s = (r - l) / (l == 0 ? 1e-6f : l); p[k] += ux * s; p[k + 1] += uy * s; p[k + 2] += uz * s; was[k] += ux * s * dead; was[k + 1] += uy * s * dead; was[k + 2] += uz * s * dead; }
        else { const float hx = cx - mx, hy = cy - my, h0 = SQRT(hx * hx + hy * hy), h = h0 == 0 ? 1 : h0, s = (r - l) * .5f; p[k] -= hx / h * s; p[k + 1] -= hy / h * s; } /* hands press the cloth in */
      }
    }
  }
}
static void layers(void) { /* each layer stays on the one beneath */
  const float dead = o[18];
  for (int q = 0; q < c[2]; q++) {
    const int i = LI[q * 4], k = LI[q * 4 + 1], a = LI[q * 4 + 2], r = LI[q * 4 + 3]; const float *f = LF + q * 6, sc = f[0], sr = f[1], u = f[2], v = f[3], gap = f[4], way = f[5], kx = p[k], ky = p[k + 1], kz = p[k + 2];
    const float ex = (p[a] - kx) * sc, ey = (p[a + 1] - ky) * sc, ez = (p[a + 2] - kz) * sc, fx = (p[r] - kx) * sr, fy = (p[r + 1] - ky) * sr, fz = (p[r + 2] - kz) * sr, ox = fy * ez - fz * ey, oy = fz * ex - fx * ez, oz = fx * ey - fy * ex, l0 = SQRT(ox * ox + oy * oy + oz * oz), l = (l0 == 0 ? 1 : l0) * way, x = ox / l, y = oy / l, z = oz / l;
    const float h = (p[i] - kx - ex * u - fx * v) * x + (p[i + 1] - ky - ey * u - fy * v) * y + (p[i + 2] - kz - ez * u - fz * v) * z; if (h >= gap) continue; const float t = gap - h, d = t * dead; p[i] += x * t; p[i + 1] += y * t; p[i + 2] += z * t; was[i] += x * d; was[i + 1] += y * d; was[i + 2] += z * d;
  }
}
OUT("solve") void solve(void) {
  const float dead = o[18], STEEP = o[19];
  for (int it = 0; it < c[5]; it++) { threads(); if (it % 2) continue; legs(); hands(); layers(); }
  for (int i = 0; i < c[0]; i++) { /* a thread may swing far out, but never doubles back up on itself */
    const int j = over[i]; if (j < 0) continue; const int k = i * 3, q = j * 3; const float l = down_[i], most = p[q + 2] - l * MIN(STEEP, MAX(-.2f, (goal[q + 2] - goal[k + 2]) / l * .45f)); if (p[k + 2] > most) { const float d = (p[k + 2] - most) * .7f; p[k + 2] -= d; was[k + 2] -= d * dead; }
  }
  for (int i = 0; i < c[0]; i++) {
    if (mass[i] == 0) continue; const int k = i * 3, j = top[i] * 3; const float x = p[k] - p[j], y = p[k + 1] - p[j + 1], z = p[k + 2] - p[j + 2], l = SQRT(x * x + y * y + z * z); if (l > reach[i]) { const float s = reach[i] / l; p[k] = p[j] + x * s; p[k + 1] = p[j + 1] + y * s; p[k + 2] = p[j + 2] + z * s; } if (p[k + 2] < .012f) p[k + 2] = .012f;
  }
}
