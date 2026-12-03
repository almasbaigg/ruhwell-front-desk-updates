import sys,os
from PIL import Image, ImageChops
a,a2,b=sys.argv[1:4]; bad=[]
def mask(x,y):
    d=ImageChops.difference(x,y).convert('L').point(lambda p:255 if p>24 else 0); d.paste(0,(0,0,300,380)); return d
for f in sorted(os.listdir(a)):
    if not f.endswith('.png'): continue
    A=Image.open(f'{a}/{f}').convert('RGB'); A2=Image.open(f'{a2}/{f}').convert('RGB'); B=Image.open(f'{b}/{f}').convert('RGB')
    if A.size!=B.size: bad.append((f,'SIZE')); continue
    real=ImageChops.multiply(mask(A,B),mask(A2,B))   # differs from BOTH baselines
    bb=real.getbbox()
    if bb: bad.append((f,bb,sum(1 for p in real.get_flattened_data() if p) if hasattr(real,'get_flattened_data') else sum(1 for p in real.getdata() if p)))
for o in bad: print(*o)
print('real differences:',len(bad))
