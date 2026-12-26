"""Reads the Thuluth artwork in art/ as separate shapes."""
import os,re,warnings; warnings.filterwarnings('ignore')
from shapely.geometry import Polygon
from shapely.ops import unary_union
ART=os.path.join(os.path.dirname(os.path.abspath(__file__)),'art')
def contours(d,n=8):
    tk=re.findall(r'[A-Za-z]|-?\d*\.?\d+(?:[eE][-+]?\d+)?',d); i=0; out=[]; cur=[]; c=None
    def num():
        nonlocal i; v=float(tk[i]); i+=1; return v
    x=y=sx=sy=0; last=None
    while i<len(tk):
        if tk[i].isalpha(): c=tk[i]; i+=1
        r=c.islower(); C=c.upper(); ox,oy=(x,y) if r else (0,0)
        if C=='Z':
            if cur: out.append(cur); cur=[]
            x,y=sx,sy; continue
        if C!='M' and not cur: cur=[(x,y)]
        if C=='M':
            if cur: out.append(cur)
            x,y=ox+num(),oy+num(); sx,sy=x,y; cur=[(x,y)]; c='l' if r else 'L'
        elif C=='L': x,y=ox+num(),oy+num(); cur.append((x,y))
        elif C=='H': x=ox+num(); cur.append((x,y))
        elif C=='V': y=oy+num(); cur.append((x,y))
        elif C in 'QC':
            p=[(x,y)]+[(ox+num(),oy+num()) for _ in range(2 if C=='Q' else 3)]
            for k in range(1,n+1):
                t=k/n;u=1-t; w=(u*u,2*u*t,t*t) if C=='Q' else (u**3,3*u*u*t,3*u*t*t,t**3)
                cur.append((sum(a*q[0] for a,q in zip(w,p)),sum(a*q[1] for a,q in zip(w,p))))
            x,y=p[-1]
        else: raise ValueError(c)
    if cur: out.append(cur)
    return out
_c={}
def pieces(n):
    """pieces of one artwork, y up, right to left"""
    if n in _c: return _c[n]
    s=open(os.path.join(ART,n+'.svg')).read(); P=[]
    for d in re.findall(r'\sd="([^"]+)"',s):
        for c in contours(d):
            c=[(x,-y) for x,y in c]
            if len(c)>3:
                p=Polygon(c).buffer(0)
                if p.area>.5: P.append(p)
    P.sort(key=lambda p:-p.area)
    dep=[sum(q.contains(p.representative_point()) for q in P if q is not p and q.area>p.area) for p in P]; out=[]
    for i,p in enumerate(P):
        if dep[i]%2: continue
        h=[q for j,q in enumerate(P) if dep[j]==dep[i]+1 and p.contains(q.representative_point())]
        out.append(p.difference(unary_union(h)) if h else p)
    _c[n]=sorted(out,key=lambda p:-p.bounds[2]); return _c[n]
def path(g,f=lambda x,y:(x,y)):
    r=''
    for p in (g.geoms if hasattr(g,'geoms') else [g]):
        if p.geom_type!='Polygon': continue
        for ring in [p.exterior,*p.interiors]: r+='M'+'L'.join('%.2f %.2f'%f(x,y) for x,y in ring.coords)+'Z'
    return r
