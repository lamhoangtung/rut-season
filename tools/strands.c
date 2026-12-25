/* Paints overlapping hairs onto surface texels. gcc -O3 -march=native -ffast-math -fopenmp -shared -fPIC strands.c -o strands.so -lm
   Every hair is an entity with a root, length, width, tint, lean and wave. A texel takes the hair lying on top of it. */
#include <math.h>
#include <stdint.h>
static inline uint32_t h3(int x, int y, int z, uint32_t s){ uint32_t h = (uint32_t)x*73856093u ^ (uint32_t)y*19349663u ^ (uint32_t)z*83492791u ^ s*2654435761u; h ^= h>>15; h *= 2246822519u; h ^= h>>13; h *= 3266489917u; h ^= h>>16; return h; }
static inline float u01(uint32_t *h){ *h = *h*1664525u+1013904223u; return (*h>>8)*(1.f/16777216.f); }
/* p,n,d: per texel position, normal, comb (xyz floats). len,wid: metres. out: along(0..1 of len, -1 none), tint, across(-1..1), height(0..1), gx (tilt across) */
void strands(int64_t N, const float *p, const float *n, const float *d, const float *len, const float *wid, float cell, uint32_t seed, float *out){
#pragma omp parallel for schedule(dynamic, 4096)
  for (int64_t i = 0; i < N; i++) {
    const float *P = p+3*i, *Nn = n+3*i, *D = d+3*i; float L = len[i], w = wid[i], *O = out+5*i; float best = -1.f; O[0] = -1; O[1] = .5f; O[2] = 0; O[3] = 0; O[4] = 0; if (L <= 0) continue;
    float T[3] = {Nn[1]*D[2]-Nn[2]*D[1], Nn[2]*D[0]-Nn[0]*D[2], Nn[0]*D[1]-Nn[1]*D[0]}; int M = (int)(L*1.25f/cell)+1; int px=1<<30,py=0,pz=0;
    int seen[3*64][3]; (void)seen; (void)px;(void)py;(void)pz;
    for (int m = 0; m <= M; m++) {
      float a = m*cell; int bx = (int)floorf((P[0]-D[0]*a)/cell), by = (int)floorf((P[1]-D[1]*a)/cell), bz = (int)floorf((P[2]-D[2]*a)/cell);
      for (int dx=-1; dx<=1; dx++) for (int dy=-1; dy<=1; dy++) for (int dz=-1; dz<=1; dz++) {
        int x=bx+dx,y=by+dy,z=bz+dz; uint32_t h=h3(x,y,z,seed); float qx=(x+u01(&h))*cell, qy=(y+u01(&h))*cell, qz=(z+u01(&h))*cell; float ex=P[0]-qx, ey=P[1]-qy, ez=P[2]-qz;
        float nn = ex*Nn[0]+ey*Nn[1]+ez*Nn[2]; if (fabsf(nn) > cell*.62f) continue;
        float Li=L*(.55f+.7f*u01(&h)), wi=w*(.55f+.9f*u01(&h)), tint=u01(&h), lean=(u01(&h)-.5f)*.42f, ph=u01(&h)*6.283f, pr=u01(&h);
        float al=ex*D[0]+ey*D[1]+ez*D[2]; if (al < 0 || al > Li) continue; float t=al/Li; float ac=ex*T[0]+ey*T[1]+ez*T[2]; ac -= lean*al + sinf(ph+t*4.5f)*w*.55f*t;
        float ww = wi*(t<.12f ? .55f+3.75f*t : 1.f)*powf(1.f-t, .55f)+1e-6f; float s=ac/ww; if (fabsf(s)>=1.f) continue; float prof=sqrtf(1.f-s*s);
        float hh = pr*.62f + .30f*t + .10f*prof; if (hh>best){ best=hh; O[0]=al/L; O[1]=tint; O[2]=s; O[3]=hh; O[4]=t; }
      }
    }
  }
}
static inline float vn(float x,float y,float z,uint32_t s){ int i=(int)floorf(x),j=(int)floorf(y),k=(int)floorf(z); float u=x-i,v=y-j,w=z-k; u=u*u*(3-2*u); v=v*v*(3-2*v); w=w*w*(3-2*w); float r=0; for(int a=0;a<8;a++){ float q=((a&1)?u:1-u)*((a&2)?v:1-v)*((a&4)?w:1-w); r+=q*((h3(i+(a&1),j+((a>>1)&1),k+(a>>2),s)>>8)*(1.f/16777216.f)); } return r; }
/* streak noise: value noise averaged along a direction, so it runs with the hair (or with the grain of the antler) */
void lic(int64_t N, const float *p, const float *d, float freq, float span, int taps, uint32_t seed, float *out){
#pragma omp parallel for schedule(static)
  for (int64_t i=0;i<N;i++){ float s=0,W=0; for(int k=0;k<taps;k++){ float t=((k+.5f)/taps-.5f)*2.f, a=t*span, w=1-t*t; s+=w*vn((p[3*i]+d[3*i]*a)*freq,(p[3*i+1]+d[3*i+1]*a)*freq,(p[3*i+2]+d[3*i+2]*a)*freq,seed); W+=w; } out[i]=s/W; }
}
void fbm(int64_t N, const float *p, float freq, int oct, uint32_t seed, float *out){
#pragma omp parallel for schedule(static)
  for (int64_t i=0;i<N;i++){ float s=0,a=.5f,f=freq,W=0; for(int o=0;o<oct;o++){ s+=a*vn(p[3*i]*f+o*7.1f,p[3*i+1]*f+o*3.3f,p[3*i+2]*f,seed+o); W+=a; a*=.5f; f*=2.03f; } out[i]=s/W; }
}
/* triangle rasteriser: uv (0..1) -> face index and barycentrics, with a gutter of `pad` texels */
void raster(int64_t F, const float *uv, int S, float pad, int32_t *face, float *bary, float *cov){
  for (int64_t f=0; f<F; f++){ const float *u=uv+6*f; float x0=u[0]*S-.5f,y0=u[1]*S-.5f,x1=u[2]*S-.5f,y1=u[3]*S-.5f,x2=u[4]*S-.5f,y2=u[5]*S-.5f; float det=(x1-x0)*(y2-y0)-(y1-y0)*(x2-x0); if (fabsf(det)<1e-9f) continue;
    float l0=hypotf(x2-x1,y2-y1), l1=hypotf(x2-x0,y2-y0), l2=hypotf(x1-x0,y1-y0), ad=fabsf(det);
    int ax=(int)floorf(fminf(x0,fminf(x1,x2))-pad), bx=(int)ceilf(fmaxf(x0,fmaxf(x1,x2))+pad), ay=(int)floorf(fminf(y0,fminf(y1,y2))-pad), by=(int)ceilf(fmaxf(y0,fmaxf(y1,y2))+pad); if(ax<0)ax=0; if(ay<0)ay=0; if(bx>S-1)bx=S-1; if(by>S-1)by=S-1;
    for(int y=ay;y<=by;y++) for(int x=ax;x<=bx;x++){ float px=x-x0,py=y-y0; float b1=(px*(y2-y0)-py*(x2-x0))/det, b2=((x1-x0)*py-(y1-y0)*px)/det, b0=1-b1-b2; float m=fminf(b0*ad/l0,fminf(b1*ad/l1,b2*ad/l2)); if(m<-pad) continue; if (m>0) m=0; int64_t i=(int64_t)y*S+x; if (m>cov[i]){ cov[i]=m; face[i]=(int32_t)f; bary[3*i]=b0; bary[3*i+1]=b1; bary[3*i+2]=b2; } } }
}
/* trilinear distance-field lookup */
void sampf(int64_t N, const float *p, const float *g, int nx, int ny, int nz, const float *org, float h, float ox, float oy, float oz, float *out){
#pragma omp parallel for schedule(static)
  for (int64_t i=0;i<N;i++){ float x=(p[3*i]+ox-org[0])/h,y=(p[3*i+1]+oy-org[1])/h,z=(p[3*i+2]+oz-org[2])/h; x=fminf(fmaxf(x,0),nx-1.01f); y=fminf(fmaxf(y,0),ny-1.01f); z=fminf(fmaxf(z,0),nz-1.01f); int a=(int)x,b=(int)y,c=(int)z; float u=x-a,v=y-b,w=z-c; const float *q=g+((int64_t)a*ny+b)*nz+c; int64_t X=(int64_t)ny*nz; int Y=nz;
    out[i]=(1-u)*((1-v)*((1-w)*q[0]+w*q[1])+v*((1-w)*q[Y]+w*q[Y+1]))+u*((1-v)*((1-w)*q[X]+w*q[X+1])+v*((1-w)*q[X+Y]+w*q[X+Y+1])); }
}
/* cell noise: distance to the border between the two nearest cells (0 on the crease, about .5 in the middle), and a random number per cell */
void cells(int64_t N, const float *p, float freq, uint32_t seed, float *out){
#pragma omp parallel for schedule(static)
  for (int64_t i=0;i<N;i++){ float x=p[3*i]*freq,y=p[3*i+1]*freq,z=p[3*i+2]*freq; int a=(int)floorf(x),b=(int)floorf(y),c=(int)floorf(z); float f1=9,f2=9,id=0;
    for(int dx=-1;dx<=1;dx++)for(int dy=-1;dy<=1;dy++)for(int dz=-1;dz<=1;dz++){ uint32_t h=h3(a+dx,b+dy,c+dz,seed); float qx=a+dx+u01(&h)-x,qy=b+dy+u01(&h)-y,qz=c+dz+u01(&h)-z,d=qx*qx+qy*qy+qz*qz; if(d<f1){ f2=f1; f1=d; id=u01(&h); } else if(d<f2) f2=d; }
    out[2*i]=sqrtf(f2)-sqrtf(f1); out[2*i+1]=id; }
}
/* the paint's own value noise (same numbers as elk_paint.noise), summed over octaves; no threads of its own, the caller has them */
static inline double kh(int64_t i,int64_t j,int64_t k){ int64_t n=((i*73856093)^(j*19349663)^(k*83492791))&0x7fffffff; n=((n^(n>>13))*1274126177)&0x7fffffff; return ((n^(n>>16))&0xffff)/65535.0; }
void paintnoise(int64_t N, const double *p, int oct, double *out){
  for (int64_t q=0;q<N;q++){ double s=0,a=.5; for(int o=0;o<oct;o++){ double m=(double)(1<<o); double x[3],t[3]; int64_t c[3]; for(int e=0;e<3;e++){ x[e]=p[3*q+e]*m+17.3*o; double f=floor(x[e]); c[e]=(int64_t)f; t[e]=x[e]-f; t[e]=t[e]*t[e]*(3-2*t[e]); } double r=0; for(int d=0;d<8;d++) r+=((d&4)?t[0]:1-t[0])*((d&2)?t[1]:1-t[1])*((d&1)?t[2]:1-t[2])*kh(c[0]+((d>>2)&1),c[1]+((d>>1)&1),c[2]+(d&1)); s+=r*a; a*=.5; } out[q]=s/(1-a*2); }
}
