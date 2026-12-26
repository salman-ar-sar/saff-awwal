"""Builds the sentence, word by word, from the shapes in art/. Units are the artwork's own; y runs up."""
import math
from artwork import *
from shapely.geometry import LineString,box as rect
from shapely.affinity import translate as T_,scale as S_
big=lambda g:max(g.geoms,key=lambda p:p.area) if hasattr(g,'geoms') else g
clip=lambda g,pts:big(g.intersection(Polygon(pts).buffer(0)))
def bez(a,b,c,d,n=24): return [tuple((1-t)**3*a[i]+3*(1-t)**2*t*b[i]+3*(1-t)*t*t*c[i]+t**3*d[i] for i in(0,1)) for t in [k/n for k in range(n+1)]]
def span(g,x):
    b=g.intersection(LineString([(x,-400),(x,50)])); L=list(b.geoms) if hasattr(b,'geoms') else [b]; return [(l.bounds[3],l.bounds[1]) for l in L]
fasl,waq,tam,tnw=pieces('alfasl'),pieces('waqafa-lillahi-taala'),pieces('tammat'),pieces('tanwih')
fai,amb,slm=pieces('faidah'),pieces('amma-badu'),pieces('slm-alayhi-assalam')
BODY,ALEF=fasl[1],fasl[0]
def pos(g,right=None,bottom=None,cx=None,cy=None,s=1):
    g=S_(g,s,s,origin=(0,0)); b=g.bounds
    dx=right-b[2] if right is not None else cx-(b[0]+b[2])/2; dy=bottom-b[1] if bottom is not None else cy-(b[1]+b[3])/2
    return T_(g,dx,dy)
# final lam: the lam of al-fasl without the stroke that joined it to the sad
def hspan(g,y,x0,x1):
    b=g.intersection(LineString([(x0,y),(x1,y)])).bounds; return b[0],b[2]
EDGE=[]
def strip(g,c,w): return big(g.union(Polygon(c+[(x-w,y) for x,y in reversed(c)]).buffer(0)))
def rightcut(g,y0,y1,x0,x1,k=.42):
    """smooth right edge from (edge,y0) down to (edge,y1), dropping the joining stroke between"""
    def e(y):  # right edge of the leftmost stroke in the window
        b=g.intersection(LineString([(x0,y),(x1,y)])); L=list(b.geoms) if hasattr(b,'geoms') else [b]; return (min((l for l in L if l.length>.5),key=lambda l:l.bounds[0]).bounds[2],y)
    a,a2,d,d2=e(y0),e(y0+6),e(y1),e(y1-3)
    n=lambda p,q:((p[0]-q[0])/math.hypot(p[0]-q[0],p[1]-q[1]),(p[1]-q[1])/math.hypot(p[0]-q[0],p[1]-q[1])); L=math.dist(a,d)*k
    u,v=n(a,a2),n(d,d2); c=bez(a,(a[0]+u[0]*L,a[1]+u[1]*L),(d[0]+v[0]*L,d[1]+v[1]*L),d); EDGE.append(c); return c
LAM=clip(BODY,[(-5,5),(200,5),(200,-120)]+rightcut(BODY,-120,-214,140,200)+[(167,-225),(140,-290),(-5,-290)])
TY=-211 # where the tip of the lam's bowl runs straight up
def withtail(g,x0,x1,y):
    """g cut at y between x0 and x1, ended with the lam's own pointed tip"""
    h0,h1=hspan(BODY,TY,-5,40); f0,f1=hspan(g,y,x0,x1); g=big(g.difference(rect(x0,y,x1,y+60)))
    t=BODY.intersection(rect(-1,TY-.3,24,-160)); return big(g.union(T_(S_(t,(f1-f0)/(h1-h0),1,origin=(h0,0)),f0-h0,y-TY)).buffer(.3).buffer(-.3))
# sad with its tooth, then the final fa of waqf
sad=clip(BODY,[(200,-100),(392,-100),(392,-260),(200,-260)])
fa=clip(waq[1],[(405,-182.5),(422,-183),(470,-192),(560,-197),(576,-194),(586,-175),(588,-138),(636,-138),(636,-213),(648,-213),(648,-252.6),(600,-262),(405,-262)])
fa=withtail(fa,405,430,-194)
dy=span(sad,200.05)[0][1]-span(fa,647.95)[0][1]; fa_=T_(fa,200.4-648,dy)
top,bot=span(sad,391.9)[0]; stem=T_(BODY.intersection(rect(455,-150,500,5)),-55)
hb=BODY.intersection(LineString([(462,-149.5),(500,-149.5)])).bounds; xi,xo=hb[0]-55,hb[2]-55
foot=Polygon(bez((xi,-149),(xi+2,-172),(xi-1,-178),(391.5,top))+bez((391.5,bot),(412,bot+7),(xo+1,-186),(xo,-149)))
SAFF=big(unary_union([sad,fa_,stem,foot]).buffer(.5).buffer(-.5))
# ta-meem of tammat with the joined waw of tanwih
tm=clip(tam[0],[(250,-60),(330,-60),(330,-200),(250,-200)])
wj=clip(tnw[2],[(198,-222.5),(245,-222.5),(262,-203),(262,-120),(338,-120),(338,-178.5),(341,-181),(346,-190),(346,-290),(198,-290)])
wj=withtail(wj,198,216,-223)
a,b=span(tm,250.1)[0],span(wj,337.9)[0]
wj=T_(wj,250.5-338,a[0]-b[0])
TAMU=big(tm.union(wj).buffer(.6).buffer(-.6)); TAMU=big(TAMU.union(TAMU.intersection(rect(238,-200,266,-160)).buffer(4).buffer(-4)))
WAW=withtail(clip(waq[1],[(640,-254.5),(712,-254.5),(712,-160),(795,-160),(795,-330),(640,-330)]),640,660,-255)
LA=S_(clip(slm[0],[(5,-5),(100,0),(100,-70)]+rightcut(slm[0],-70,-112.5,62,85)+[(64,-119),(56,-130),(42,-137),(22,-146),(5,-130)]),2,2,origin=(0,0))
def local(g,b,r):
    """smooths a small jog inside box b only"""
    z=rect(*b); return big(g.difference(z).union(g.buffer(r).buffer(-2*r).buffer(r).intersection(z)).buffer(.15).buffer(-.15))
LAM=strip(LAM,EDGE[0],7); LA=local(strip(LA,[(2*x,2*y) for x,y in EDGE[1]],7),(58,-135,86,-75),2.5)
FA=fai[0]; DOT=fasl[2]; TWO=tam[2]; SHADDA=tam[3]; FATHA=tam[4]; HAMZA=amb[0]; DAMMA=fasl[14]
B=ALEF.bounds[1]
def atimmu():
    al=pos(ALEF,right=560,bottom=B); t=pos(TAMU,right=536,bottom=B-62); tx=t.bounds[2]-55; z=pos(ALEF,right=320,bottom=B+6)
    return [('b',al),('b',t),('b',z),('d',pos(HAMZA,cx=538,cy=32)),('d',pos(TWO,cx=tx-4,cy=-45)),('m',pos(FATHA,cx=540,cy=68)),
      ('m',pos(FATHA,cx=tx+5,cy=-232)),('m',pos(SHADDA,cx=375,cy=-88)),('m',pos(DAMMA,cx=378,cy=-32,s=.75))]
def assaff():
    f=SAFF.bounds
    return [('b',pos(ALEF,right=f[2]+38,bottom=B)),('b',SAFF),('d',pos(DOT,cx=170,cy=-88)),('m',pos(SHADDA,cx=158,cy=-42)),('m',pos(FATHA,cx=160,cy=2)),
      ('m',pos(SHADDA,cx=318,cy=-100)),('m',pos(FATHA,cx=322,cy=-58))]
def awwal(first):
    r=min(g.bounds[0] for k,g in first if k=='b'); la=pos(LA,right=r-10,bottom=B-24); q=la.bounds
    w=pos(WAW,right=q[2]-72,bottom=B-66); l=pos(LAM,right=w.bounds[2]-133,bottom=B-50); wb,lb=w.bounds,l.bounds
    return first+[('b',la),('b',w),('b',l),('d',pos(HAMZA,cx=q[0]+63,cy=2,s=.82)),('m',pos(FATHA,cx=q[0]+63,cy=30,s=.8)),
      ('m',pos(SHADDA,cx=wb[2]-46,cy=-108)),('m',pos(FATHA,cx=wb[2]-58,cy=-72,s=.72)),('m',pos(FATHA,cx=lb[2]-75,cy=-100))]
def alawwal(): return awwal([('b',pos(ALEF,right=560,bottom=B))])
def falawwal(): 
    f=pos(FA,right=560,bottom=B-6); return awwal([('b',f),('d',pos(DOT,cx=535,cy=-92)),('m',pos(FATHA,cx=532,cy=-52))])
K=3.05; WORDS=[[(k,S_(T_(g,0,-B),K,K,origin=(0,0))) for k,g in w] for w in (atimmu(),assaff(),alawwal(),falawwal())]
FA=S_(FA,K,K,origin=(0,0))
def box(w):
    b=[g.bounds for _,g in w]; return min(q[0] for q in b),min(q[1] for q in b),max(q[2] for q in b),max(q[3] for q in b)
