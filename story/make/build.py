# puts the script into the page and tells it which films exist: python3 build.py
import os,glob
d=os.path.dirname(os.path.abspath(__file__)); h=open(d+'/page.html').read(); j=open(d+'/story.js').read()
f=sorted(os.path.basename(p)[:-4] for p in glob.glob(d+'/../media/*.mp4') if os.path.getsize(p)>20000)
j=j.replace('/*films*/',', '.join("'%s'"%n for n in f))
h=h.replace('<script src="story.js"></script>','<script>\n'+j+'</script>'); open(d+'/../index.html','w').write(h); print(len(h),'films:',f)
