// Static light transport for the district. Quads share the exact triangle
// split used in WebGL. Every lamp, lit window and glowing sign is a source;
// the only constant term is a very small cool fill.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <embree3/rtcore.h>
#include <vector>
using namespace std;

struct Vec {
  float x, y, z;
  Vec operator+(Vec v) const { return {x + v.x, y + v.y, z + v.z}; }
  Vec operator-(Vec v) const { return {x - v.x, y - v.y, z - v.z}; }
  Vec operator*(Vec v) const { return {x * v.x, y * v.y, z * v.z}; }
  Vec operator*(float a) const { return {x * a, y * a, z * a}; }
  float dot(Vec b) const { return x * b.x + y * b.y + z * b.z; }
  Vec cross(Vec b) const {
    return {y * b.z - z * b.y, z * b.x - x * b.z, x * b.y - y * b.x};
  }
  Vec unit() const { return *this * (1.f / sqrtf(max(1.e-14f, dot(*this)))); }
  float lum() const { return .3f * x + .55f * y + .15f * z; }
};
struct Face {
  Vec a, b, c, d, albedo;
  float emit, thin; // radiance scale, transmitted fraction for cloth
  int w, h, start;
  Vec pos(float u, float v) const {
    return a * ((1 - u) * (1 - v)) + b * (u * (1 - v)) + c * (u * v) +
           d * ((1 - u) * v);
  }
};
struct Lamp {
  Vec p, color;
  float radius, reach;
};
struct Sampler {
  unsigned seed;
  float rand01() {
    seed ^= seed << 13;
    seed ^= seed >> 17;
    seed ^= seed << 5;
    return seed * (1.f / 4294967296.f);
  }
  Vec jitter() { return Vec{rand01() - .5f, rand01() - .5f, rand01() - .5f}; }
};
struct Ray {
  RTCIntersectContext ctx;
  RTCRayHit hit;
  Ray() { rtcInitIntersectContext(&ctx); }
  void start(Vec p, Vec dir, float far) {
    hit.ray = {p.x, p.y, p.z, .001f, dir.x, dir.y, dir.z, 0, far, ~0u, 0, 0};
    hit.hit.geomID = RTC_INVALID_GEOMETRY_ID;
  }
};
struct World {
  RTCDevice device = rtcNewDevice(nullptr);
  RTCScene scene = rtcNewScene(device);
  World(int count, Face *faces) {
    auto geo = rtcNewGeometry(device, RTC_GEOMETRY_TYPE_TRIANGLE);
    auto vertex = (Vec *)rtcSetNewGeometryBuffer(
        geo, RTC_BUFFER_TYPE_VERTEX, 0, RTC_FORMAT_FLOAT3, 12, 4 * count);
    auto index = (unsigned *)rtcSetNewGeometryBuffer(
        geo, RTC_BUFFER_TYPE_INDEX, 0, RTC_FORMAT_UINT3, 12, 2 * count);
    for (int i = 0; i < count; i++) {
      auto &f = faces[i];
      vertex[4 * i] = f.a;
      vertex[4 * i + 1] = f.b;
      vertex[4 * i + 2] = f.c;
      vertex[4 * i + 3] = f.d;
      // Leaf cards are porous and would otherwise cast solid squares.
      for (auto k : {0, 1, 2, 0, 2, 3})
        *index++ = 4 * i + (f.thin > .9f ? 0 : k);
    }
    rtcCommitGeometry(geo);
    rtcAttachGeometry(scene, geo);
    rtcReleaseGeometry(geo);
    rtcCommitScene(scene);
  }
  ~World() {
    rtcReleaseScene(scene);
    rtcReleaseDevice(device);
  }
  float visible(Ray &ray, Sampler &rng, Vec p, Vec delta, float radius, int n) {
    int seen = 0;
    for (int k = 0; k < n; k++) {
      ray.start(p, delta + rng.jitter() * radius, .996f);
      rtcOccluded1(scene, &ray.ctx, &ray.hit.ray);
      if (ray.hit.ray.tfar > 0)
        seen++;
    }
    return seen / float(n);
  }
};

extern "C" void bake(int count, Face *faces, int nl, Lamp *lights, Vec *direct,
                     Vec *result, Vec *heading, int samples) {
  World world(count, faces);
  int total = 0;
  for (int i = 0; i < count; i++)
    total = max(total, faces[i].start + faces[i].w * faces[i].h);
  // Direct light, with colour carried through cloth from its far side.
#pragma omp parallel for schedule(dynamic, 16)
  for (int i = 0; i < count; i++) {
    auto &f = faces[i];
    auto U = (f.b - f.a).unit(), N = U.cross(f.d - f.a).unit(), V = N.cross(U);
    Vec mid = f.pos(.5, .5);
    float extent = 0;
    for (auto &p : {f.a, f.b, f.c, f.d})
      extent = max(extent, sqrtf((p - mid).dot(p - mid)));
    vector<Lamp> local;
    for (int j = 0; j < nl; j++) {
      auto d = lights[j].p - mid;
      float r = extent + lights[j].reach;
      if ((f.thin > 0 || d.dot(N) > -.08f - extent * .02f) && d.dot(d) < r * r)
        local.push_back(lights[j]);
    }
    Ray ray;
    Sampler rng{(unsigned)i * 9137u + 1939u};
    for (int y = 0; y < f.h; y++)
      for (int x = 0; x < f.w; x++) {
        int t = f.start + y * f.w + x;
        Vec p = f.pos((x + .5f) / f.w, (y + .5f) / f.h);
        Vec sum{}, head{};
        for (auto &l : local) {
          Vec delta = l.p - p;
          float d2 = delta.dot(delta);
          if (d2 > l.reach * l.reach)
            continue;
          float ndl = N.dot(delta) / sqrtf(d2 + .001f), side = 1, pass = 1;
          Vec tint{1, 1, 1};
          if (ndl <= 0) {
            if (f.thin <= 0)
              continue;
            side = -1;
            pass = f.thin;
            tint = f.albedo * 1.7f + Vec{.06f, .06f, .06f};
          }
          float fade = 1 - d2 / (l.reach * l.reach);
          float power =
              fabsf(ndl) * fade * fade * pass / (d2 + .12f);
          if (power * l.color.lum() < .0004f)
            continue;
          power *= world.visible(ray, rng, p + N * (.009f * side), delta - N * (.009f * side), l.radius,
                                 max(1, samples / 6));
          Vec c = l.color * tint * power;
          sum = sum + c;
          Vec dir = delta * (1.f / sqrtf(d2 + .001f));
          if (side < 0)
            dir = N;
          head = head + dir * c.lum();
        }
        direct[t] = sum;
        heading[t] = {head.dot(U), head.dot(V), head.dot(N)};
      }
  }
  // Two gathers: windows and signs join the lamps on the first, and the second
  // lets that light turn one more corner.
  vector<Vec> source(direct, direct + total), indirect(total);
  for (int bounce = 0; bounce < 2; bounce++) {
    int n = bounce ? samples * 2 : max(6, samples / 2);
#pragma omp parallel for schedule(dynamic, 16)
    for (int i = 0; i < count; i++) {
      auto &f = faces[i];
      auto U = (f.b - f.a).unit(), N = U.cross(f.d - f.a).unit(),
           V = N.cross(U);
      Ray ray;
      Sampler rng{(unsigned)i * 7717u + 4409u + bounce * 77u};
      vector<Vec> texels(f.w * f.h);
      for (int y = 0; y < f.h; y++)
        for (int x = 0; x < f.w; x++) {
          int t = f.start + y * f.w + x;
          Vec p = f.pos((x + .5f) / f.w, (y + .5f) / f.h) + N * .009f;
          Vec sum{}, head{};
          float angle = rng.rand01() * 6.283185f;
          for (int k = 0; k < n; k++) {
            float r2 = (k + rng.rand01()) / n;
            angle += 2.399963f;
            Vec d = (U * cosf(angle) + V * sinf(angle)) * sqrtf(r2) +
                    N * sqrtf(1 - r2);
            ray.start(p, d, 26);
            rtcIntersect1(world.scene, &ray.ctx, &ray.hit);
            auto hit = ray.hit.hit;
            float ao = 1;
            Vec got{};
            if (hit.geomID != RTC_INVALID_GEOMETRY_ID) {
              auto &other = faces[hit.primID / 2];
              float u = hit.u + hit.v, v = hit.v;
              if (hit.primID & 1) {
                u = hit.u;
                v = hit.u + hit.v;
              }
              int ix = clamp(int(u * other.w), 0, other.w - 1);
              int iy = clamp(int(v * other.h), 0, other.h - 1);
              Vec s = source[other.start + iy * other.w + ix];
              Vec lit = s * other.albedo;
              got = lit * (.8f / (1 + .2f * lit.lum()));
              Vec face = (other.b - other.a).cross(other.d - other.a);
              if (other.emit > 0 && face.dot(d) < 0)
                got = got + other.albedo * min(other.emit, 2.6f);
              float dist = ray.hit.ray.tfar;
              ao = .02f + .98f * dist / (dist + 2.4f);
            }
            got = got + Vec{.0105f, .0152f, .0225f} * (ao * (.6f + .6f * d.z));
            sum = sum + got;
            head = head + d * got.lum();
          }
          texels[y * f.w + x] = sum * (1.f / n);
          if (bounce) {
            Vec &H = heading[t];
            H = H + Vec{head.dot(U), head.dot(V), head.dot(N)} * (1.f / n);
          }
        }
      // Filter only the stochastic part so contact shadows stay crisp.
      for (int pass = 0; pass < 2; pass++) {
        vector<Vec> old = texels;
        for (int y = 0; y < f.h; y++)
          for (int x = 0; x < f.w; x++) {
            Vec sum{};
            float weight = 0;
            for (int v = max(0, y - 1); v <= min(f.h - 1, y + 1); v++)
              for (int u = max(0, x - 1); u <= min(f.w - 1, x + 1); u++) {
                float w = (u == x ? 2 : 1) * (v == y ? 2 : 1);
                sum = sum + old[v * f.w + u] * w;
                weight += w;
              }
            texels[y * f.w + x] = sum * (1 / weight);
          }
      }
      copy(texels.begin(), texels.end(), indirect.begin() + f.start);
    }
    for (int t = 0; t < total; t++)
      source[t] = direct[t] + indirect[t];
  }
  for (int t = 0; t < total; t++) {
    result[t] = source[t];
    float k = 1.f / max(1e-5f, result[t].lum());
    // Shorter vectors mean less directional light.
    heading[t] = heading[t] * k;
  }
}

// Fluence on a regular grid. Fog, steam, clouds and moving cars sample this.
extern "C" void volume(int count, Face *faces, int nl, Lamp *lights, int *size,
                       float *lo, float *step, Vec *out) {
  World world(count, faces);
#pragma omp parallel for schedule(dynamic, 4) collapse(2)
  for (int z = 0; z < size[2]; z++)
    for (int y = 0; y < size[1]; y++) {
      Ray ray;
      Sampler rng{(unsigned)(z * 977 + y * 131 + 17)};
      for (int x = 0; x < size[0]; x++) {
        Vec p{lo[0] + (x + .5f) * step[0], lo[1] + (y + .5f) * step[1],
              lo[2] + (z + .5f) * step[2]};
        Vec sum{};
        for (int j = 0; j < nl; j++) {
          auto &l = lights[j];
          float reach = l.reach * 1.35f;
          Vec d = l.p - p;
          float d2 = d.dot(d);
          if (d2 > reach * reach)
            continue;
          float fade = 1 - d2 / (reach * reach);
          float v = world.visible(ray, rng, p, d, .5f, 3);
          sum = sum + l.color * (fade * fade * v / (d2 + 1.1f));
        }
        out[(z * size[1] + y) * size[0] + x] = sum;
      }
    }
}

// Coincident faces flicker as the camera moves. Probe each face along its own
// normal and list neighbours that lie in the same plane and face the same way.
// The first faces along each ray, nearest first. A ray is a point and the whole way to go.
extern "C" void cast(int count, Face *faces, int n, float *rays, int most,
                     int *ids, float *far) {
  World world(count, faces);
#pragma omp parallel for schedule(dynamic, 512)
  for (int i = 0; i < n; i++) {
    float *r = rays + 6 * i, from = 0;
    int *id = ids + i * most;
    Ray ray;
    for (int k = 0, tries = 0; k < most && tries < 60; tries++) {
      ray.start({r[0], r[1], r[2]}, {r[3], r[4], r[5]}, 1);
      ray.hit.ray.tnear = from;
      rtcIntersect1(world.scene, &ray.ctx, &ray.hit);
      if (ray.hit.hit.geomID == RTC_INVALID_GEOMETRY_ID)
        break;
      from = ray.hit.ray.tfar;
      if (int f = ray.hit.hit.primID / 2; !k || id[k - 1] != f) {
        id[k] = f;
        far[i * most + k++] = from;
      }
      from += 2e-5f;
    }
  }
}

extern "C" int coplanar(int count, Face *faces, float gap, int *pairs,
                        int limit) {
  World world(count, faces);
  int found = 0;
#pragma omp parallel for schedule(dynamic, 256)
  for (int i = 0; i < count; i++) {
    auto &f = faces[i];
    Vec N = (f.b - f.a).cross(f.d - f.a).unit();
    Ray ray;
    int last = -1;
    for (int s = 0; s < 25; s++) {
      Vec p = f.pos((s % 5 + .5f) / 5, (s / 5 + .5f) / 5);
      float from = 0;
      for (int step = 0; step < 6; step++) {
        ray.start(p + N * gap, N * -1.f, 2 * gap);
        ray.hit.ray.tnear = from;
        rtcIntersect1(world.scene, &ray.ctx, &ray.hit);
        if (ray.hit.hit.geomID == RTC_INVALID_GEOMETRY_ID)
          break;
        from = ray.hit.ray.tfar + 1e-5f;
        int j = ray.hit.hit.primID / 2;
        if (j == i || j == last)
          continue;
        auto &g = faces[j];
        Vec M = (g.b - g.a).cross(g.d - g.a).unit();
        if (M.dot(N) < .995f)
          continue;
        int slot;
#pragma omp atomic capture
        slot = found++;
        if (slot < limit) {
          pairs[2 * slot] = i;
          pairs[2 * slot + 1] = j;
        }
        last = j;
      }
    }
  }
  return min(found, limit);
}

// A face is buried when every ray leaving it meets the inside of something
// solid. No camera can see it, so it never needs to reach the GPU.
extern "C" int buried(int count, Face *faces, unsigned char *hidden) {
  World world(count, faces);
  int total = 0;
#pragma omp parallel for schedule(dynamic, 128) reduction(+ : total)
  for (int i = 0; i < count; i++) {
    auto &f = faces[i];
    auto U = (f.b - f.a).unit(), N = U.cross(f.d - f.a).unit(), V = N.cross(U);
    Ray ray;
    Sampler rng{(unsigned)i * 6151u + 97u};
    bool seen = f.thin > .9f;
    for (int s = 0; s < 21 && !seen; s++) {
      Vec p = f.pos((s % 7 + .06f + .88f * rng.rand01()) / 7,
                    (s / 7 + .06f + .88f * rng.rand01()) / 3) +
              N * .004f;
      for (int k = 0; k < 12 && !seen; k++) {
        float r2 = (k + rng.rand01()) / 12, a = 6.283185f * rng.rand01();
        Vec d = (U * cosf(a) + V * sinf(a)) * sqrtf(r2) + N * sqrtf(1 - r2);
        ray.start(p, d, 400);
        rtcIntersect1(world.scene, &ray.ctx, &ray.hit);
        if (ray.hit.hit.geomID == RTC_INVALID_GEOMETRY_ID) {
          seen = true;
          break;
        }
        auto &g = faces[ray.hit.hit.primID / 2];
        seen = (g.b - g.a).cross(g.d - g.a).dot(d) < 0;
      }
    }
    hidden[i] = !seen;
    total += !seen;
  }
  return total;
}
