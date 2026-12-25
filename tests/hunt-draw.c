// Draws one picture of furred animals from a scene file on stdin, raw RGB on stdout. Fur shells and hair cards follow the formulas in
// js/coat.js, so a coat judged here looks much the same on the page. Used by hunt-draw.mjs.  cc -O3 -march=native -ffast-math -o x hunt-draw.c -lm
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
typedef float F;
typedef struct { int w, h; uint8_t *d; int ch; } Tex;
typedef struct { int type, n, t, layers, tc, tn, two; F k, rough; F tint[3]; F *p, *nr, *uv, *c, *fur, *x; uint32_t *i; } Mesh;
static void rd(void *p, size_t n) { if (fread(p, 1, n, stdin) != n) { fprintf(stderr, "short scene\n"); exit(1); } }
static int ri(void) { int32_t v; rd(&v, 4); return v; }
static F rf(void) { F v; rd(&v, 4); return v; }
static F *arr(int n) { F *p = malloc(4 * (size_t)n + 4); rd(p, 4 * (size_t)n); return p; }
static F lin[256];
static F cl(F x, F a, F b) { return x < a ? a : x > b ? b : x; }
static F ss(F a, F b, F x) { F t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
static F dot(const F *a, const F *b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
static void nrm(F *a) { F l = 1 / (sqrtf(dot(a, a)) + 1e-9f); a[0] *= l; a[1] *= l; a[2] *= l; }
static void crs(const F *a, const F *b, F *o) { o[0] = a[1] * b[2] - a[2] * b[1]; o[1] = a[2] * b[0] - a[0] * b[2]; o[2] = a[0] * b[1] - a[1] * b[0]; }
static void tap(const Tex *t, F u, F v, F *o, int srgb) {
  F x = u * t->w - .5f, y = (1 - v) * t->h - .5f; int X = floorf(x), Y = floorf(y); F a = x - X, b = y - Y; memset(o, 0, 16);
  for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) { int xx = X + i, yy = Y + j; xx = xx < 0 ? 0 : xx >= t->w ? t->w - 1 : xx; yy = yy < 0 ? 0 : yy >= t->h ? t->h - 1 : yy; F q = (i ? a : 1 - a) * (j ? b : 1 - b); const uint8_t *d = t->d + (yy * (size_t)t->w + xx) * t->ch; for (int k = 0; k < t->ch; k++) o[k] += q * (srgb && k < 3 ? lin[d[k]] : d[k] / 255.f); } }
static F film(F x) { x *= 1.05f; F a = x * (2.51f * x + .03f) / (x * (2.43f * x + .59f) + .14f); return 255 * powf(cl(a, 0, 1), 1 / 2.2f); }
// shadow map
#define SM 1536
static F *sh, sr[3], su[3], sd[3], sc[3], sk;
static void sproj(const F *p, F *o) { F q[3] = {p[0] - sc[0], p[1] - sc[1], p[2] - sc[2]}; o[0] = SM * .5f + dot(q, sr) * sk; o[1] = SM * .5f - dot(q, su) * sk; o[2] = -dot(q, sd); }
static F lit(const F *p, F bias) { F o[3]; sproj(p, o); F s = 0; int n = 0; for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { int x = o[0] + i * 1.3f, y = o[1] + j * 1.3f; n++; if (x < 0 || y < 0 || x >= SM || y >= SM) { s++; continue; } s += sh[y * SM + x] > o[2] - bias; } return s / n; }
int main(void) {
  for (int i = 0; i < 256; i++) lin[i] = i > 10 ? powf((i / 255.f + .055f) / 1.055f, 2.4f) : i / 255.f / 12.92f;
  int W = ri(), H = ri(), nt = ri(), nm = ri(), clay = ri(), ground = ri(); F eye[3], f[3], r[3], u[3], L[3]; rd(eye, 12); rd(f, 12); rd(r, 12); rd(u, 12); rd(L, 12); F k = rf(), sun = rf(), sky = rf(); F at[3]; rd(at, 12); F span = rf(); nrm(L);
  Tex *T = calloc(nt + 1, sizeof(Tex)); for (int i = 0; i < nt; i++) { T[i].w = ri(); T[i].h = ri(); T[i].ch = ri(); size_t n = (size_t)T[i].w * T[i].h * T[i].ch; T[i].d = malloc(n); rd(T[i].d, n); }
  Mesh *M = calloc(nm + 1, sizeof(Mesh));
  for (int m = 0; m < nm; m++) { Mesh *q = M + m; q->type = ri(); q->n = ri(); q->t = ri(); q->layers = ri(); q->tc = ri(); q->tn = ri(); q->two = ri(); q->k = rf(); q->rough = rf(); rd(q->tint, 12); q->p = arr(q->n * 3); q->nr = arr(q->n * 3); q->uv = arr(q->n * 2); q->c = arr(q->n * 4); q->fur = arr(q->n * 4); q->x = arr(q->n * 4); q->i = malloc(12 * (size_t)q->t); rd(q->i, 12 * (size_t)q->t); }
  size_t N = (size_t)W * H; F *C = malloc(N * 12), *Z = malloc(N * 4);
  // shadows
  sh = malloc(SM * SM * 4); for (int i = 0; i < SM * SM; i++) sh[i] = 1e9; memcpy(sd, L, 12); { F up[3] = {0, 1, 0}; if (fabsf(L[1]) > .95f) { up[0] = 1; up[1] = 0; } crs(up, sd, sr); nrm(sr); crs(sd, sr, su); } memcpy(sc, at, 12); sk = SM / span;
  for (int m = 0; m < nm; m++) { Mesh *q = M + m; if (q->type == 2 || q->type == 3) continue; for (int t = 0; t < q->t; t++) { F a[3], b[3], c[3]; sproj(q->p + q->i[t * 3] * 3, a); sproj(q->p + q->i[t * 3 + 1] * 3, b); sproj(q->p + q->i[t * 3 + 2] * 3, c); F A = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (fabsf(A) < 1e-9f) continue; int x0 = floorf(fminf(a[0], fminf(b[0], c[0]))), x1 = ceilf(fmaxf(a[0], fmaxf(b[0], c[0]))), y0 = floorf(fminf(a[1], fminf(b[1], c[1]))), y1 = ceilf(fmaxf(a[1], fmaxf(b[1], c[1]))); if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 >= SM) x1 = SM - 1; if (y1 >= SM) y1 = SM - 1;
    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) { F X = x + .5f, Y = y + .5f, g = ((b[0] - X) * (c[1] - Y) - (c[0] - X) * (b[1] - Y)) / A, h = ((c[0] - X) * (a[1] - Y) - (a[0] - X) * (c[1] - Y)) / A, e = 1 - g - h; if (g < 0 || h < 0 || e < 0) continue; F z = g * a[2] + h * b[2] + e * c[2]; if (z < sh[y * SM + x]) sh[y * SM + x] = z; } } }
  F SKY[3] = {.40f * sky, .47f * sky, .56f * sky}, GND[3] = {.20f * sky, .155f * sky, .085f * sky}, SUN[3] = {2.55f * sun, 2.2f * sun, 1.72f * sun};
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) { size_t i = y * (size_t)W + x; F a = (x + .5f - W * .5f) / k, b = (H * .5f - y - .5f) / k, d[3]; for (int e = 0; e < 3; e++) d[e] = f[e] + r[e] * a + u[e] * b; F *c = C + i * 3; Z[i] = 1e9; F v = cl(.5f + d[1] * 1.2f, 0, 1); c[0] = .20f + .22f * v; c[1] = .21f + .27f * v; c[2] = .15f + .37f * v; if (ground && d[1] < -1e-4f) { F t = (0 - eye[1]) / d[1]; if (t > 0 && t < 60) { F p[3] = {eye[0] + d[0] * t, .001f, eye[2] + d[2] * t}; F s = lit(p, .004f), n = .85f + .3f * sinf(p[0] * 31 + 3 * sinf(p[2] * 17)) * sinf(p[2] * 37 + 2 * sinf(p[0] * 23)); F fog = expf(-t / 40); F A[3] = {.17f, .125f, .06f}; for (int e = 0; e < 3; e++) c[e] = (A[e] * n * (SKY[e] * .8f + s * SUN[e] * L[1] * .8f)) * fog + c[e] * (1 - fog); Z[i] = t; } } }
  F *S = NULL; int cap = 0;
  for (int pass = 0; pass < 3; pass++) for (int m = 0; m < nm; m++) { Mesh *q = M + m; if ((q->type == 2) != (pass == 1) || (q->type == 3) != (pass == 2)) continue; int lay = q->type == 2 ? q->layers : 1; if (q->n > cap) S = realloc(S, (cap = q->n) * 24);
    for (int l = 0; l < lay; l++) { F h = q->type == 2 ? (l + 1.f) / lay : 0;
      for (int i = 0; i < q->n; i++) { F p[3], *n = q->nr + i * 3; memcpy(p, q->p + i * 3, 12); if (q->type == 2) { F *g = q->fur + i * 4, len = g[3] * q->k, a = len * (.42f * h - .12f * h * h), b = len * powf(h, 1.4f), hang = -.35f * ss(.04f, .09f, g[3]); for (int e = 0; e < 3; e++) p[e] += n[e] * a + (g[e] * .85f + (e == 1 ? hang : 0)) * b; } F d[3] = {p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]}, D = dot(d, f); S[i * 6] = W * .5f + dot(d, r) / D * k; S[i * 6 + 1] = H * .5f - dot(d, u) / D * k; S[i * 6 + 2] = D; memcpy(S + i * 6 + 3, p, 12); }
      for (int t = 0; t < q->t; t++) { uint32_t ia = q->i[t * 3], ib = q->i[t * 3 + 1], ic = q->i[t * 3 + 2]; F *a = S + ia * 6, *b = S + ib * 6, *c = S + ic * 6; if (a[2] < .03f || b[2] < .03f || c[2] < .03f) continue; F A = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (fabsf(A) < 1e-9f || (!q->two && A > 0)) continue;
        int x0 = floorf(fminf(a[0], fminf(b[0], c[0]))), x1 = ceilf(fmaxf(a[0], fmaxf(b[0], c[0]))), y0 = floorf(fminf(a[1], fminf(b[1], c[1]))), y1 = ceilf(fmaxf(a[1], fmaxf(b[1], c[1]))); if (x1 < 0 || y1 < 0 || x0 >= W || y0 >= H) continue; if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 >= W) x1 = W - 1; if (y1 >= H) y1 = H - 1;
        F *na = q->nr + ia * 3, *nb = q->nr + ib * 3, *nc = q->nr + ic * 3, *ua = q->uv + ia * 2, *ub = q->uv + ib * 2, *uc = q->uv + ic * 2, tg[3], bt[3]; { F e1[3], e2[3], u1 = ub[0] - ua[0], v1 = ub[1] - ua[1], u2 = uc[0] - ua[0], v2 = uc[1] - ua[1], dt = u1 * v2 - v1 * u2; dt = fabsf(dt) < 1e-14f ? 1e-14f : dt; for (int e = 0; e < 3; e++) { e1[e] = b[3 + e] - a[3 + e]; e2[e] = c[3 + e] - a[3 + e]; } for (int e = 0; e < 3; e++) { tg[e] = (e1[e] * v2 - e2[e] * v1) / dt; bt[e] = (e2[e] * u1 - e1[e] * u2) / dt; } }
        for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) { F X = x + .5f, Y = y + .5f, g = ((b[0] - X) * (c[1] - Y) - (c[0] - X) * (b[1] - Y)) / A, w = ((c[0] - X) * (a[1] - Y) - (a[0] - X) * (c[1] - Y)) / A, e = 1 - g - w; if (g < 0 || w < 0 || e < 0) continue; g /= a[2]; w /= b[2]; e /= c[2]; F z = 1 / (g + w + e); size_t i = y * (size_t)W + x; if (z >= Z[i]) continue; g *= z; w *= z; e *= z;
          F n[3], p[3], V[3], uv[2] = {g * ua[0] + w * ub[0] + e * uc[0], g * ua[1] + w * ub[1] + e * uc[1]}, col[4], hair[4] = {.5f, .5f, .5f, 0}, al = 1, rough = q->rough; for (int j = 0; j < 3; j++) { n[j] = g * na[j] + w * nb[j] + e * nc[j]; p[j] = g * a[3 + j] + w * b[3 + j] + e * c[3 + j]; V[j] = eye[j] - p[j]; } nrm(n); nrm(V); F ed = 1 - fabsf(dot(n, V));
          for (int j = 0; j < 4; j++) col[j] = g * q->c[ia * 4 + j] + w * q->c[ib * 4 + j] + e * q->c[ic * 4 + j];
          F ex[4]; for (int j = 0; j < 4; j++) ex[j] = g * q->x[ia * 4 + j] + w * q->x[ib * 4 + j] + e * q->x[ic * 4 + j];
          if (q->two && dot(n, V) < 0 && q->type != 3) for (int j = 0; j < 3; j++) n[j] = -n[j];
          if (q->type == 1 || q->type == 2) { F len = q->type == 2 ? g * q->fur[ia * 4 + 3] + w * q->fur[ib * 4 + 3] + e * q->fur[ic * 4 + 3] : 0; if (q->type == 2 && (ed < .33f || len * q->k < .0015f)) continue; if (q->tn >= 0) tap(T + q->tn, uv[0], uv[1], hair, 0); if (q->type == 2) { F tall = hair[2] * ss(.33f, .74f, ed), cut = .20f + .72f * h; al = ss(cut - .08f, cut + .08f, tall); if (al < .06f) continue; }
            F o[4]; if (q->tc >= 0) { tap(T + q->tc, uv[0], uv[1], o, 1); memcpy(col, o, 12); } for (int j = 0; j < 3; j++) col[j] *= q->tint[j]; if (q->type == 2) for (int j = 0; j < 3; j++) col[j] *= .84f + .24f * h; rough = 1;
            F tx = (hair[0] * 2 - 1), ty = (hair[1] * 2 - 1), tz = sqrtf(fmaxf(.05f, 1 - tx * tx - ty * ty)), t1[3], b1[3]; F d1 = dot(tg, n); for (int j = 0; j < 3; j++) t1[j] = tg[j] - n[j] * d1; nrm(t1); crs(n, t1, b1); if (dot(b1, bt) < 0) for (int j = 0; j < 3; j++) b1[j] = -b1[j]; for (int j = 0; j < 3; j++) n[j] = n[j] * tz + t1[j] * tx + b1[j] * ty; nrm(n); }
          if (q->type == 3) { F o[4], rt[4]; tap(T + q->tn, uv[0], uv[1], o, 1); tap(T + q->tc, ex[2], ex[3], rt, 1); F strand = cl((o[0] - .35f) * 1.9f, 0, 1); al = o[3] * ss(ex[1] - .10f, ex[1] + .16f, ed); if (al < .12f) continue; al = ss(.12f, .62f, al); for (int j = 0; j < 3; j++) col[j] = o[j] * col[j] * rt[j] * q->tint[j]; (void)strand; if (dot(n, V) < 0) for (int j = 0; j < 3; j++) n[j] = -n[j]; }
          if (clay) { col[0] = .5f; col[1] = .47f; col[2] = .43f; }
          F s = lit(p, q->type == 3 ? .02f : .012f), nl = fmaxf(0, dot(n, L)); if (q->type != 1 || q->tn >= 0) nl = q->type == 4 ? nl : fmaxf(0, (dot(n, L) + .15f) / 1.15f); F up = .5f + .5f * n[1], op = q->type == 3 ? .85f * ex[0] + .15f : 1; if (q->type == 1 || q->type == 2) op = .15f + .85f * (g * q->x[ia * 4] + w * q->x[ib * 4] + e * q->x[ic * 4]);
          F out[3], hv[3]; for (int j = 0; j < 3; j++) hv[j] = V[j] + L[j]; nrm(hv); F sp = 0; if (rough < .9f) { F a2 = rough * rough; a2 *= a2; F nh = fmaxf(0, dot(n, hv)), dd = nh * nh * (a2 - 1) + 1; F fr = .04f + .96f * powf(1 - fmaxf(0, dot(V, hv)), 5); sp = fminf(8, a2 / (3.1416f * dd * dd) * fr * .25f / fmaxf(.1f, dot(n, V))) * nl; }
          F rim = powf(ed, 3) * .5f * (q->type == 2 || q->type == 3 || q->type == 1 ? 1 : 0); for (int j = 0; j < 3; j++) { F amb = (GND[j] + (SKY[j] - GND[j]) * up) * op; out[j] = col[j] * (amb + SUN[j] * nl * s / 1.0f * .55f) + SUN[j] * sp * s + col[j] * rim * SUN[j] * s * .5f * fmaxf(0, dot(n, L) + .4f); }
          if (q->type == 5) { F R[3], vn = dot(V, n); for (int j = 0; j < 3; j++) R[j] = 2 * vn * n[j] - V[j]; F fr = .03f + .97f * powf(1 - fmaxf(vn, 0), 5); F wnd = ss(.30f, .12f, hypotf(R[0] * r[0] + R[1] * r[1] + R[2] * r[2] + .16f, R[1] - .52f)); for (int j = 0; j < 3; j++) out[j] += SKY[j] * (.5f * wnd + fr * (R[1] > 0 ? 1.f : .2f)); }
          F *c0 = C + i * 3; for (int j = 0; j < 3; j++) c0[j] = c0[j] * (1 - al) + out[j] * al; if (al > .5f) Z[i] = z; } } } }
  uint8_t *O = malloc(N * 3); for (size_t i = 0; i < N * 3; i++) O[i] = film(C[i]); fwrite(O, 1, N * 3, stdout); return 0; }
