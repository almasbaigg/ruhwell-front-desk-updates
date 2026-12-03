import json,sys
a=json.load(open(sys.argv[1])); b=json.load(open(sys.argv[2])); n=0
for st in a:
  for sel in a[st]:
    if a[st][sel] is None or b[st].get(sel) is None:
      if (a[st][sel] is None) != (b[st].get(sel) is None): print(st,sel,'presence differs'); n+=1
      continue
    for p,v in a[st][sel].items():
      if b[st][sel][p]!=v: print(st,'|',sel,'|',p,':',v,'->',b[st][sel][p]); n+=1
print('differences:',n)
