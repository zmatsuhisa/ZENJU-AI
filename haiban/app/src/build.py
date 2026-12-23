import os
S=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')+'/'
s=open(S+'index.html').read()
a=s.index('</style><style>')+len('</style><style>')
head=s[:a]
scripts=['check.js','app.js','lib/xlsx-0.20.3.full.min.js','lib/pdf-3.11.174.worker.min.js','lib/pdf-3.11.174.min.js','lib/ocr/tesseract.min.js','ocr.js','output.js']
out=head+'\n'+open(S+'src/app.css').read()+'</style>\n</head><body>\n'+open(S+'src/body.html').read().rstrip('\n')+'\n'+''.join(f'<script src="{x}"></script>\n' for x in scripts)+'</body></html>\n'
open(S+'index.html','w').write(out);print(len(out))
