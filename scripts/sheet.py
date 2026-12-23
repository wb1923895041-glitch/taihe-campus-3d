import sys
from PIL import Image
out,cols,*fs=sys.argv[1:]; cols=int(cols); w=1920//cols; h=w*9//16
o=Image.new('RGB',(cols*w,-(-len(fs)//cols)*h))
for i,f in enumerate(fs): o.paste(Image.open(f).convert('RGB').resize((w,h)),(i%cols*w,i//cols*h))
o.save(out,quality=88)
