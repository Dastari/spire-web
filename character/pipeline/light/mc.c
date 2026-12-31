// White Monte Carlo of two-layer skin. For each wavelength it follows photons
// with almost no absorption and writes, for each one that comes out again,
// how far away it came out and how far it travelled in each layer. Any
// melanin or blood content is then applied afterwards by Beer-Lambert.
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <omp.h>
static inline uint64_t nx(uint64_t*s){uint64_t x=*s;x^=x>>12;x^=x<<25;x^=x>>27;*s=x;return x*2685821657736338717ULL;}
static inline float U(uint64_t*s){return ((nx(s)>>40)+0.5f)*(1.f/16777216.f);}
static float fres(float n1,float n2,float c1){ // unpolarised, from n1 into n2
  float s=n1/n2*sqrtf(fmaxf(0,1-c1*c1)); if(s>=1)return 1; float c2=sqrtf(1-s*s);
  float a=(n1*c1-n2*c2)/(n1*c1+n2*c2),b=(n1*c2-n2*c1)/(n1*c2+n2*c1);return .5f*(a*a+b*b);}
// film: skin->water->air, incoherent sum of all reflections inside the film
static float top(float n,float c,int wet){
  if(!wet)return fres(n,1.f,c);
  float s=n/1.33f*sqrtf(fmaxf(0,1-c*c)); if(s>=1)return 1; float cw=sqrtf(1-s*s);
  float a=fres(n,1.33f,c),b=fres(1.33f,1.f,cw); return a+(1-a)*(1-a)*b/(1-a*b);}
int main(int ac,char**av){ // out nphot te_cm n wet ; then lines: musp_e musp_d
  const char*out=av[1];long N=atol(av[2]);float te=atof(av[3]),n=atof(av[4]);int wet=atoi(av[5]);int K=(ac-6)/2;
  const float g=.8f,floor_mu=.2f; FILE*f=fopen(out,"wb");
  for(int k=0;k<K;k++){float me=atof(av[6+2*k])/(1-g),md=atof(av[7+2*k])/(1-g);
    float*rec=malloc(N*4*sizeof(float));long cnt=0;
    #pragma omp parallel
    {uint64_t s=88172645463325252ULL^(0x9E3779B97F4A7C15ULL*(omp_get_thread_num()+1+64*(k+1)));for(int i=0;i<20;i++)nx(&s);
     #pragma omp for schedule(dynamic,2000)
     for(long p=0;p<N;p++){float x=0,y=0,z=0,ux=0,uy=0,uz=1,le=0,ld=0,w=1;
       // cosine-weighted entry, refracted
       float q=U(&s),si=sqrtf(q)/n,ph=6.2831853f*U(&s);ux=si*cosf(ph);uy=si*sinf(ph);uz=sqrtf(1-si*si);
       float tau=-logf(U(&s));
       for(int it=0;it<60000;it++){int epi=z<te; if(z==te)epi=uz<0; float mu=epi?me:md; float d=tau/mu; float db=1e9f;
         if(epi){db=uz>0?(te-z)/uz:uz<0?-z/uz:1e9f;}else if(uz<0)db=(te-z)/uz;
         if(d<db){x+=ux*d;y+=uy*d;z+=uz*d;if(epi)le+=d;else ld+=d;
           float c=(1-g*g)/(1-g+2*g*U(&s));c=(1+g*g-c*c)/(2*g);float st=sqrtf(fmaxf(0,1-c*c)),f2=6.2831853f*U(&s),cp=cosf(f2),sp=sinf(f2);
           if(fabsf(uz)>.9999f){ux=st*cp;uy=st*sp;uz=c*(uz>0?1:-1);}
           else{float t=sqrtf(1-uz*uz),a=st*(ux*uz*cp-uy*sp)/t+ux*c,b=st*(uy*uz*cp+ux*sp)/t+uy*c;uz=-st*cp*t+uz*c;ux=a;uy=b;}
           float l=1/sqrtf(ux*ux+uy*uy+uz*uz);ux*=l;uy*=l;uz*=l;
           tau=-logf(U(&s));
           if(le+ld>12.f){float keep=.9f;if(U(&s)>keep)break;w/=keep;}
         }else{x+=ux*db;y+=uy*db;if(epi)le+=db;else ld+=db;tau-=db*mu;if(tau<1e-7f)tau=1e-7f;
           if(epi&&uz<0){z=0;float R=top(n,-uz,wet);if(U(&s)<R){uz=-uz;}else{long i;
               #pragma omp atomic capture
               i=cnt++;
               float*o=rec+4*i;o[0]=sqrtf(x*x+y*y);o[1]=le;o[2]=ld;o[3]=w;break;}}
           else z=te;
         }
       }}
    }
    int64_t c=cnt;fwrite(&c,8,1,f);fwrite(rec,16,cnt,f);free(rec);fprintf(stderr,"%d %ld\n",k,cnt);
  }fclose(f);return 0;}
