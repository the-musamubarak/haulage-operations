"""Makes src/data/geo/*.json from Overture Maps. Run it again to pick up new roads.
  pip install overturemaps shapely
  python scripts/build-road-network.py 2026-12-16.0      (any current Overture release)
Everything it makes is OpenStreetMap data under the Open Database Licence 1.0. The sample theft spots in server/sampleRoutes.json were made from it once."""
import sys,json,math,pathlib
from collections import defaultdict
import pyarrow.compute as pc, shapely
from overturemaps import core
from shapely.geometry import LineString, mapping, shape
from shapely.ops import substring
REL=sys.argv[1]; OUT=pathlib.Path(__file__).parent.parent/'src/data/geo'; TOL=.0003; CL=['motorway','trunk','primary']
def get(kind,cols,extra):
    d,f=core._prepare_query(kind,(2.6,4.2,14.75,13.95),REL,30,120,True); return d.to_table(columns=cols,filter=f&extra)
areas=get('division_area',['geometry','subtype','names'],(pc.field('country')=='NG')&pc.field('subtype').isin(['country','region'])).to_pylist()
t=get('segment',['geometry','class','connectors'],(pc.field('subtype')=='road')&pc.field('class').isin(CL))
def save(n,x): (OUT/n).write_text(json.dumps(x,separators=(',',':'),ensure_ascii=False))

# Borders
T=[r for r in areas if r['subtype']=='region']; F=[]
def rnd(c): return [rnd(x) for x in c] if isinstance(c[0],(list,tuple)) else [round(c[0],4),round(c[1],4)]
for r,x in zip(T,shapely.coverage_simplify([shapely.from_wkb(r['geometry']) for r in T],.006)):
    if x.geom_type!='Polygon': x=shapely.MultiPolygon([p for p in x.geoms if p.area>.0005] or [max(x.geoms,key=lambda p:p.area)])
    m=mapping(x); n=r['names']['primary']; F.append({'type':'Feature','properties':{'name':'FCT' if 'Federal' in n else n},'geometry':{'type':m['type'],'coordinates':rnd(m['coordinates'])}})
save('states.json',{'type':'FeatureCollection','features':F})
u=shapely.union_all([shape(f['geometry']) for f in F]); u=shapely.Polygon((u if u.geom_type=='Polygon' else max(u.geoms,key=lambda p:p.area)).exterior)
save('outside.json',{'type':'Feature','properties':{},'geometry':{'type':'Polygon','coordinates':[[[-60,-50],[80,-50],[80,60],[-60,60],[-60,-50]],rnd(list(u.exterior.coords)[::-1])]}})
save('outline.json',{'type':'Polygon','coordinates':[rnd(list(u.buffer(.05).simplify(.05).exterior.coords))]})

# Roads
ng=shapely.union_all([shapely.from_wkb(r['geometry']) for r in areas if r['subtype']=='country']).buffer(.01); shapely.prepare(ng)
def hav(a,b):
    p=math.pi/180; x=math.sin((b[1]-a[1])*p/2)**2+math.cos(a[1]*p)*math.cos(b[1]*p)*math.sin((b[0]-a[0])*p/2)**2; return 12742000*math.asin(math.sqrt(x))
adj=defaultdict(dict); E=[]
for g,c,cn in zip(t['geometry'].to_pylist(),t['class'].to_pylist(),t['connectors'].to_pylist()):
    if c not in CL: continue
    l=shapely.from_wkb(g)
    if not ng.intersects(l): continue
    cn=sorted(cn,key=lambda k:k['at'])
    for p,q in zip(cn,cn[1:]):
        if q['at']<=p['at'] or p['connector_id']==q['connector_id']: continue
        s=substring(l,p['at'],q['at'],normalized=True); co=list(s.coords); E.append([p['connector_id'],q['connector_id'],c,co])
print('raw edges',len(E))
adj=defaultdict(set)
for i,e in enumerate(E): adj[e[0]].add(i); adj[e[1]].add(i)
# largest connected part
seen={};best=None
for s in list(adj):
    if s in seen: continue
    st=[s];seen[s]=s;n=0
    while st:
        u=st.pop();n+=1
        for i in adj[u]:
            for w in E[i][:2]:
                if w not in seen: seen[w]=s;st.append(w)
    if not best or n>best[0]: best=(n,s)
print('largest part',best[0],'of',len(adj))
for i,e in enumerate(E):
    if seen[e[0]]!=best[1]: E[i]=None
adj=defaultdict(set)
for i,e in enumerate(E):
    if e: adj[e[0]].add(i); adj[e[1]].add(i)
L=lambda co:sum(hav(a,b) for a,b in zip(co,co[1:]))
def join():
    todo=list(adj)
    while todo:
        u=todo.pop()
        if u not in adj or len(adj[u])!=2: continue
        i,j=adj[u]; a,b=E[i],E[j]
        o=a[0] if a[1]==u else a[1]; w=b[0] if b[1]==u else b[1]
        if o==w or o==u or w==u: continue
        ca=a[3] if a[1]==u else a[3][::-1]; cb=b[3] if b[0]==u else b[3][::-1]
        k=len(E); rank=['motorway','trunk','primary','secondary']; E.append([o,w,max(a[2],b[2],key=rank.index),ca+cb[1:]])
        for z in (o,w): adj[z].discard(i); adj[z].discard(j); adj[z].add(k)
        E[i]=E[j]=None; del adj[u]
# Join pieces through plain points, then drop short stubs, and join again.
join()
for u in list(adj):
    if len(adj[u])==1:
        i=next(iter(adj[u])); e=E[i]; o=e[0] if e[1]==u else e[1]
        if L(e[3])<1500 and len(adj[o])>1: adj[o].discard(i); E[i]=None; del adj[u]
join()
E=[e for e in E if e]; ids={}; 
def enc(co):
    o='';pa=pb=0
    for x,y in co:
        a,b=round(y*1e5),round(x*1e5)
        for v in(a-pa,b-pb):
            v=~(v<<1) if v<0 else v<<1
            while v>=32: o+=chr((32|(v&31))+63); v>>=5
            o+=chr(v+63)
        pa,pb=a,b
    return o
R=[];pts=0;km=0
for a,b,c,co in E:
    m=L(co); km+=m/1000; s=list(LineString(co).simplify(TOL).coords); pts+=len(s)
    R.append([ids.setdefault(a,len(ids)),ids.setdefault(b,len(ids)),round(m),['motorway','trunk','primary','secondary'].index(c),enc(s)])
save('roads.json',{'source':f'OpenStreetMap contributors, via Overture Maps {REL}. Licence: ODbL 1.0','edges':R}); print(len(R),'roads,',round(km),'km')
