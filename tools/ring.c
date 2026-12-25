// The mountains around the meadow, as one long strip: real elevation (USGS 3DEP by way of the AWS terrain tiles) and real aerial
// pictures (USGS The National Map), both public domain, seen from a spot in Jackson Hole and one in Rocky Mountain National Park,
// lit by the game's own sun, with foothills and forests planted in front.
// gcc -O3 -march=native -fopenmp ring.c -lm -o ring; ring <dir with rasters> <out prefix> <width> <supersampling> [tree sprites dir]
// Out: <prefix>_c.raw (rgb float: sun + sky light), <prefix>_m.raw (share of sunlight, distance in metres, coverage)
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define PI 3.14159265358979
#define E0 -11.0 // lowest and highest elevation shown, degrees
#define E1 21.0
typedef struct { int w, h; double m, x0, y0, n; float *f; unsigned char *c; } Ras;
typedef struct { Ras *H, *I; double lat, lon, az, bear, hw, vs; double px, py, ix, iy, h0; } Src;
static Ras load(const char *d, const char *n, int img) {
  char p[512]; Ras r = {0}; snprintf(p, 512, "%s/%s.raw.txt", d, n); FILE *f = fopen(p, "r"); if (!f || fscanf(f, "%d %d %lf %lf %lf %lf", &r.w, &r.h, &r.m, &r.x0, &r.y0, &r.n) != 6) { printf("no %s\n", p); exit(1); } fclose(f);
  snprintf(p, 512, "%s/%s.raw", d, n); f = fopen(p, "rb"); size_t k = (size_t)r.w * r.h; if (img) { r.c = malloc(k * 3); k = fread(r.c, 3, k, f); } else { r.f = malloc(k * 4); k = fread(r.f, 4, k, f); } fclose(f); return r;
}
static double cl(double x, double a, double b) { return x < a ? a : x > b ? b : x; }
static double ss(double a, double b, double x) { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
static double mix(double a, double b, double t) { return a + (b - a) * t; }
static unsigned hsh(int x, int y, int s) { unsigned h = x * 374761393u + y * 668265263u + s * 2246822519u; h = (h ^ (h >> 13)) * 1274126177u; return h ^ (h >> 16); }
static double rn(int x, int y, int s) { return hsh(x, y, s) / 4294967296.0; }
static double noise(double x, double y, int s) { int i = floor(x), j = floor(y); double u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return mix(mix(rn(i, j, s), rn(i + 1, j, s), u), mix(rn(i, j + 1, s), rn(i + 1, j + 1, s), u), v); }
static double fbm(double x, double y, int o, int s) { double a = 0, w = .5; for (int i = 0; i < o; i++) { a += w * noise(x, y, s + i); x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; w *= .5; } return a / (1 - w * 2 + 1e-9 + 0) ; }
static float hs(const Ras *r, double x, double y) { if (x < 1 || y < 1 || x >= r->w - 2 || y >= r->h - 2) return NAN; int i = x, j = y; double u = x - i, v = y - j; const float *p = r->f + (size_t)j * r->w + i; return (p[0] * (1 - u) + p[1] * u) * (1 - v) + (p[r->w] * (1 - u) + p[r->w + 1] * u) * v; }
static int img(const Ras *r, double x, double y, double *c) { if (!r || x < 1 || y < 1 || x >= r->w - 2 || y >= r->h - 2) return 0; int i = x, j = y; double u = x - i, v = y - j; const unsigned char *p = r->c + ((size_t)j * r->w + i) * 3; for (int k = 0; k < 3; k++) { double q = ((p[k] * (1 - u) + p[k + 3] * u) * (1 - v) + (p[r->w * 3 + k] * (1 - u) + p[r->w * 3 + k + 3] * u) * v) / 255; c[k] = pow(q, 2.2); } return 1; }

static Ras T13, I14, T11, R12, RI; static Src S[4]; static int NS;
static double SX, SY, SZ; // sun
static void place(Src *s) { Ras *r = s->H; double X = (s->lon + 180) / 360, t = tan(s->lat * PI / 180), Y = (1 - log(t + sqrt(1 + t * t)) / PI) / 2; s->px = X * r->n - r->x0; s->py = Y * r->n - r->y0; if (s->I) { s->ix = X * s->I->n - s->I->x0; s->iy = Y * s->I->n - s->I->y0; } s->h0 = hs(r, s->px, s->py); }
static double wrap(double a) { while (a > 180) a -= 360; while (a < -180) a += 360; return a; }
// real ground, metres above the meadow, at game (x, z)
static double real(double x, double z, double *alt) {
  double r = hypot(x, z), a = atan2(z, x) * 180 / PI, W = 0, H = 0, A = 0;
  for (int i = 0; i < NS; i++) { Src *s = &S[i]; double w = 1 - ss(s->hw - 9, s->hw + 9, fabs(wrap(a - s->az))); if (w <= 0) continue; double b = (s->bear + wrap(a - s->az)) * PI / 180, px = s->px + sin(b) * r / s->H->m, py = s->py - cos(b) * r / s->H->m; float h = hs(s->H, px, py); if (h != h) h = s->h0; W += w; H += w * (h - s->h0) * s->vs; A += w * h; }
  if (alt) *alt = W > 0 ? A / W : 2000; return (W > 0 ? H / W : 0) - r * r / 1.47e7;
}
static double sunGap(double az) { return ss(16, 52, fabs(wrap(az - 36))); }
static double foot(double x, double z) { // gentle wooded ridges between the meadow and the range
  double r = hypot(x, z), a = atan2(z, x) * 180 / PI, g = mix(.42, 1, sunGap(a)), n1 = fbm(x / 340 + 5, z / 340, 4, 11), n2 = fbm(x / 900 - 3, z / 900 + 8, 4, 31), n3 = fbm(x / 60, z / 60, 3, 71);
  double h = -26 - 10 * ss(210, 330, r) + 10 * ss(330, 420, r); h += g * (20 + 74 * n1) * ss(300, 640, r) * (1 - .55 * ss(760, 1100, r)); h += g * (40 + 250 * n2) * ss(950, 1900, r); return h + (n3 - .5) * 5 * ss(230, 400, r);
}
static double H(double x, double z, double *alt) { double r = hypot(x, z), al, h = real(x, z, &al), f = foot(x, z), k = ss(2200, 3600, r); if (alt) *alt = al; if (r < 2200) return f; double hi = mix(f, fmax(h, f - 500 * k), k); return hi; }
static double lit(double x, double y, double z) { // 0..1 of the sun disc seen from here
  double t = 14, m = 1; for (int i = 0; i < 130; i++) { double c = y + SY * t - H(x + SX * t, z + SZ * t, 0); if (c < -t * .012) return 0; m = fmin(m, .5 + c / (t * .024)); t *= 1.055; if (t > 11000 || y + SY * t > 2400) break; } return cl(m, 0, 1);
}
static double wood(double x, double z, double r) { double n = fbm(x / 260 + 40, z / 260 - 20, 4, 91), e = fbm(x / 45, z / 45, 2, 17); return ss(.44, .50, n + (e - .5) * .16 + .07 * ss(420, 1200, r)); }
static double gold(double x, double z) { return ss(.56, .60, fbm(x / 150 - 9, z / 150 + 3, 3, 131)); }
typedef struct { float s[3], k[3], a; } Px; // sun part, sky part, coverage
static Px *SP[5]; static const double HT[5] = {15.7, 12.7, 8.6, 11.9, 10.2};
typedef struct { float x, z, r, h; int k; } Tree;
static int far1(const void *a, const void *b) { float d = ((Tree *)b)->r - ((Tree *)a)->r; return d > 0 ? 1 : d < 0 ? -1 : 0; }

int main(int c, char **v) {
  const char *d = v[1]; int W = atoi(v[3]) * atoi(v[4]), q = atoi(v[4]), Hh = (int)round(W * (E1 - E0) / 360); Hh -= Hh % q;
  T13 = load(d, "t13", 0); I14 = load(d, "i14", 1); T11 = load(d, "teton", 0); R12 = load(d, "r12", 0); RI = load(d, "ri13", 1);
  double el = 13 * PI / 180, sa = atan2(.58031, .79889); SX = cos(el) * cos(sa); SY = sin(el); SZ = cos(el) * sin(sa);
  // which real view fills which part of the circle: game azimuth, compass bearing, half width, height scale
  S[0] = (Src){&T13, &I14, 43.7145, -110.7298, 216, 283, 78, 1.0}; S[1] = (Src){&T13, &I14, 43.8637, -110.7106, 336, 284, 44, .92}; S[2] = (Src){&R12, &RI, 40.3753, -105.5031, 99, 292, 41, 1.45}; S[3] = (Src){&T11, 0, 43.7145, -110.7298, 37, 128, 24, 1.0}; NS = 4; for (int i = 0; i < NS; i++) place(&S[i]);
  float *D = malloc((size_t)W * Hh * 4), *C = calloc((size_t)W * Hh * 6, 4), *A = calloc((size_t)W * Hh, 4);
#pragma omp parallel for schedule(dynamic, 32)
  for (int i = 0; i < W; i++) {
    double a = ((i + .5) / W - .5) * 2 * PI, ca = cos(a), sa = sin(a); int row = 0; double pr = 205, pe = -90;
    for (double r = 205; r < 23500 && row < Hh; r *= 1.0032) {
      double x = ca * r, z = sa * r, h = H(x, z, 0), e = atan2(h - 2.4, r) * 180 / PI;
      while (row < Hh) {
        double er = E0 + (row + .5) / Hh * (E1 - E0); if (er > e) break;
        double t = e > pe ? cl((er - pe) / (e - pe), 0, 1) : 1, R = pr + (r - pr) * t; size_t id = (size_t)(Hh - 1 - row) * W + i; D[id] = R; A[id] = 1; row++;
        double X = ca * R, Z = sa * R, alt, Y = H(X, Z, &alt), eps = R < 2500 ? 5 : 11, nx = (H(X - eps, Z, 0) - H(X + eps, Z, 0)) / (2 * eps), nz = (H(X, Z - eps, 0) - H(X, Z + eps, 0)) / (2 * eps), nl = 1 / sqrt(1 + nx * nx + nz * nz), alb[3]; nx *= nl; nz *= nl;
        double u = fbm(X / 26, Z / 26, 4, 3), u2 = fbm(X / 420, Z / 420, 4, 5);
        // near ground: dry meadow, sage, dark floor under the trees
        double wd = wood(X, Z, R), nr[3] = {mix(.40, .30, u2) * (.7 + .6 * u), mix(.30, .235, u2) * (.7 + .6 * u), mix(.15, .125, u2) * (.7 + .6 * u)}; double sg = ss(.45, .58, fbm(X / 8 + 3, Z / 8, 3, 201) * .55 + fbm(X / 110, Z / 110 + 7, 3, 211) * .45), ru = ss(.52, .64, fbm(X / 60 - 4, Z / 60, 4, 221)); for (int k = 0; k < 3; k++) nr[k] = mix(mix(nr[k], (double[]){.245, .150, .078}[k], ru * .55), (double[]){.165, .172, .105}[k], sg * .62); // sagebrush and rusty patches
        for (int k = 0; k < 3; k++) nr[k] = mix(nr[k], (double[]){.050, .044, .030}[k], wd * .9);
        double fr[3] = {.10, .105, .07}, ci[3], Wt = 0, s3[3] = {0};
        for (int s = 0; s < NS; s++) { Src *q = &S[s]; double w = 1 - ss(q->hw - 9, q->hw + 9, fabs(wrap(a * 180 / PI - q->az))); if (w <= 0) continue; double b = (q->bear + wrap(a * 180 / PI - q->az)) * PI / 180; if (!q->I || !img(q->I, q->ix + sin(b) * R / q->I->m, q->iy - cos(b) * R / q->I->m, ci)) { double fo = ss(.42, .55, fbm(X / 300, Z / 300, 4, 9)); for (int k = 0; k < 3; k++) ci[k] = mix((double[]){.21, .165, .09}[k], (double[]){.026, .036, .022}[k], fo); }
          else { // take the noon light of the aerial picture off again
            double nn = cl(nx * sin((150 - b * 180 / PI + a * 180 / PI) * PI / 180) * .5 + nl * .82, .45, 1.1) / .9, L = ci[0] * .3 + ci[1] * .6 + ci[2] * .1; for (int k = 0; k < 3; k++) ci[k] = pow(cl((ci[k] * .55 + L * .45 * (double[]){1.05, .99, .94}[k]) / nn, 0, 1), 1.12) * .92; }
          Wt += w; for (int k = 0; k < 3; k++) s3[k] += w * ci[k]; }
        if (Wt > 0) for (int k = 0; k < 3; k++) fr[k] = s3[k] / Wt; double nf = ss(1900, 3400, R); for (int k = 0; k < 3; k++) alb[k] = mix(nr[k], fr[k], nf);
        // first snow of October on the high ledges
        double lum = alb[0] * .3 + alb[1] * .6 + alb[2] * .1, sn = ss(2950, 3850, alt + (fbm(X / 700, Z / 700, 4, 41) - .5) * 700 + (u - .5) * 420) * ss(.52, .86, nl + (lum - .16) * .8 + (u - .5) * .34) * nf; for (int k = 0; k < 3; k++) alb[k] = mix(alb[k], (double[]){.78, .81, .86}[k], sn * .93);
        double sh = lit(X, Y + .5 + R * .0006, Z), ndl = fmax(0, nx * SX + nl * SY + nz * SZ), ao = .62 + .38 * nl; if (R < 2500) ndl = mix(ndl, .5 * (ndl + .5), .6); if (wd > 0 && R < 3400) sh *= 1 - .8 * wd * (1 - nf);
        float *o = C + id * 6; for (int k = 0; k < 3; k++) { double sc = (double[]){6.2, 5.208, 3.968}[k], kc = (double[]){1.2704, 1.8162, 2.6406}[k]; o[k] = alb[k] * .3183 * sc * ndl * sh; o[k + 3] = alb[k] * .3183 * (kc * ao * (.5 + .5 * nl) + (double[]){.5, .4, .22}[k] * .7); }
      }
      if (e > pe) pe = e; pr = r;
    }
  }
  printf("terrain done %d x %d\n", W, Hh); fflush(stdout);
  if (c > 5) {
    const char *nm[5] = {"spruce0", "spruce1", "spruce2", "aspen0", "aspen1"}; char p[512]; for (int k = 0; k < 5; k++) { snprintf(p, 512, "%s/%s.raw", v[5], nm[k]); FILE *f = fopen(p, "rb"); if (!f) { printf("no %s\n", p); return 1; } SP[k] = malloc(sizeof(Px) * 8 * 320 * 640); if (fread(SP[k], sizeof(Px), 8 * 320 * 640, f) != 8 * 320 * 640) return 1; fclose(f); }
    int cap = 900000, n = 0; Tree *T = malloc(cap * sizeof(Tree)); double g = 5.2;
    for (double r = 222; r < 3500; r += g) { g = r < 700 ? 4.6 : r < 1500 ? 6.2 : 9; int m = 2 * PI * r / g; for (int i = 0; i < m && n < cap; i++) { double a = (i + rn(i, (int)r, 1)) / m * 2 * PI - PI, R = r + g * (rn(i, (int)r, 2) - .5), x = cos(a) * R, z = sin(a) * R, w = wood(x, z, R); if (rn(i, (int)r, 3) > w * .86 + .012) continue; double go = gold(x, z), u = rn(i, (int)r, 4); int k = rn(i, (int)r, 5) < go * .9 ? 3 + (u > .6) : u < .45 ? 0 : u < .8 ? 1 : 2; T[n++] = (Tree){x, z, R, HT[k] * (.62 + .55 * rn(i, (int)r, 6)) * (R > 1500 ? 1.15 : 1), k}; } }
    qsort(T, n, sizeof(Tree), far1); printf("trees %d\n", n); fflush(stdout); float *vis = malloc(n * 4), *yy = malloc(n * 4);
#pragma omp parallel for schedule(dynamic, 256)
    for (int i = 0; i < n; i++) { double y = H(T[i].x, T[i].z, 0); yy[i] = y; vis[i] = lit(T[i].x, y + 6, T[i].z); }
    double ppd = W / 360.;
#pragma omp parallel for schedule(static, 1)
    for (int band = 0; band < 64; band++) { int b0 = (long)W * band / 64, b1 = (long)W * (band + 1) / 64; // each band paints far to near on its own
      for (int i = 0; i < n; i++) { Tree *t = &T[i]; double az = atan2(t->z, t->x), cx = (az / (2 * PI) + .5) * W, hw = t->h * .25 / t->r * 180 / PI * ppd; for (int w = -1; w < 2; w++) { double x0 = cx + w * W - hw, x1 = cx + w * W + hw; if (x1 < b0 || x0 >= b1) continue;
          double yb = (E1 - atan2(yy[i] - 2.4 - .2, t->r) * 180 / PI) * ppd, yt = (E1 - atan2(yy[i] + t->h - 2.6, t->r) * 180 / PI) * ppd, f = atan2(-cos(az), -sin(az)) / (2 * PI) + 1; int vw = ((int)floor(f * 8 + .5)) % 8; Px *sp = SP[t->k] + 0; double dens = wood(t->x, t->z, t->r), tint = .78 + .44 * rn(i, 7, 7); int ix = (int)fmax(b0, floor(x0)), jx = (int)fmin(b1 - 1, ceil(x1)), iy = (int)fmax(0, floor(yt)), jy = (int)fmin(Hh - 1, ceil(yb)); double st = 640 / (yb - yt); int B = cl(st, 1, 24);
          for (int y = iy; y <= jy; y++) for (int x = ix; x <= jx; x++) { size_t id = (size_t)y * W + x; double u = (x + .5 - x0) / (x1 - x0), vv = (y + .5 - yt) / (yb - yt); if (u < 0 || u >= 1 || vv < 0 || vv >= 1) continue; if (A[id] > 0 && D[id] < t->r - 3) continue; // behind a ridge
              double s0[3] = {0}, k0[3] = {0}, a0 = 0; int cnt = 0, U = u * 320, V = vv * 640, sb = B > 2 ? (B + 1) / 2 : 1; for (int e = 0; e < B; e += sb) for (int g = 0; g < B; g += sb) { int uu = U + g - B / 2, v2 = V + e - B / 2; cnt++; if (uu < 0 || uu > 319 || v2 < 0 || v2 > 639) continue; Px *p = sp + ((size_t)v2 * 320 * 8 + vw * 320 + uu); for (int k = 0; k < 3; k++) { s0[k] += p->s[k]; k0[k] += p->k[k]; } a0 += p->a; }
              a0 /= cnt; if (a0 < .01) continue; double up = 1 - vv, sf = vis[i] * mix(1, mix(.22, 1, ss(.25, .8, up)), dens), kf = mix(1, mix(.42, 1, ss(.0, .75, up)), dens); float *o = C + id * 6; for (int k = 0; k < 3; k++) { o[k] = o[k] * (1 - a0) + s0[k] / cnt * sf * tint; o[k + 3] = o[k + 3] * (1 - a0) + k0[k] / cnt * kf * tint; } if (a0 > .35) D[id] = t->r; A[id] = A[id] + (1 - A[id]) * a0; if (D[id] == 0) D[id] = t->r; }
        } } }
  }
  int w = W / q, h = Hh / q; float *OC = malloc((size_t)w * h * 12), *OM = malloc((size_t)w * h * 12);
  for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) { double s = 0, a = 0, e = 0, t[3] = {0}, dd = 0; for (int j = 0; j < q; j++) for (int i = 0; i < q; i++) { size_t id = (size_t)(y * q + j) * W + x * q + i; float *o = C + id * 6; for (int k = 0; k < 3; k++) { t[k] += o[k] + o[k + 3]; s += o[k]; e += o[k] + o[k + 3]; } a += A[id]; dd += D[id] * A[id]; } size_t o = ((size_t)y * w + x) * 3; for (int k = 0; k < 3; k++) OC[o + k] = a > 0 ? t[k] / a : 0; OM[o] = e > 0 ? s / e : 0; OM[o + 1] = a > 0 ? dd / a : 0; OM[o + 2] = a / (q * q); }
  char p[512]; snprintf(p, 512, "%s_c.raw", v[2]); FILE *f = fopen(p, "wb"); fwrite(OC, 12, (size_t)w * h, f); fclose(f); snprintf(p, 512, "%s_m.raw", v[2]); f = fopen(p, "wb"); fwrite(OM, 12, (size_t)w * h, f); fclose(f); printf("SIZE %d %d\n", w, h); return 0;
}
