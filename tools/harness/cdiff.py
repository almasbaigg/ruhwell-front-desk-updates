import json,sys,collections
a=json.load(open(sys.argv[1])); b=json.load(open(sys.argv[2])); n=0; byprop=collections.Counter(); shown=0
for v in a:
  for k,s in a[v].items():
    t=b.get(v,{}).get(k)
    if t is None: print(v,k,'missing'); n+=1; continue
    if s==t: continue
    da=dict(x.split('=',1) for x in s.split(';') if '=' in x); db=dict(x.split('=',1) for x in t.split(';') if '=' in x)
    for p in da:
      if da[p]!=db.get(p):
        n+=1; byprop[p]+=1
        if shown<int(sys.argv[3] if len(sys.argv)>3 else 40): print(v,'|',k[-90:],'|',p,':',da[p][:60],'->',str(db.get(p))[:60]); shown+=1
print('differences:',n, dict(byprop.most_common(15)))
