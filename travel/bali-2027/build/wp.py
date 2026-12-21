import json,urllib.request,urllib.parse,time,re,html,sys,os
UA={'User-Agent':'TravelBookletBuilder/1.0 (personal non-commercial)'}
def get(u):
  for i in range(5):
    try: return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=30).read()
    except urllib.error.HTTPError as e:
      if e.code!=429: raise
      time.sleep(20*(i+1))
  raise Exception('429')
cr=json.load(open('credits.json'))
for k,art in [a.split('=') for a in sys.argv[1:]]:
  if os.path.exists(f'../img/{k}.jpg'): continue
  try:
    d=json.loads(get('https://en.wikipedia.org/api/rest_v1/page/summary/'+urllib.parse.quote(art)))
    src=d['thumbnail']['source'].split('?')[0]
    fn=urllib.parse.unquote(src.split('/')[-2]) if '/thumb/' in src else urllib.parse.unquote(src.split('/')[-1])
    big=re.sub(r'/\d+px-','/960px-',src) if '/thumb/' in src else src
    time.sleep(3)
    open(f'../img/{k}.jpg','wb').write(get(big))
    time.sleep(3)
    m=json.loads(get('https://en.wikipedia.org/w/api.php?'+urllib.parse.urlencode({'action':'query','titles':'File:'+fn,'prop':'imageinfo','iiprop':'extmetadata|url','format':'json'})))
    ii=list(m['query']['pages'].values())[0]['imageinfo'][0];e=ii['extmetadata']
    cr[k]={'title':'File:'+fn,'page':ii['descriptionurl'],'artist':re.sub('<[^>]+>','',html.unescape(e.get('Artist',{}).get('value',''))).strip()[:80],'license':e.get('LicenseShortName',{}).get('value','')}
    json.dump(cr,open('credits.json','w'),ensure_ascii=False,indent=1)
    print(k,fn,cr[k]['license'],flush=True)
  except Exception as ex: print(k,'FAIL',ex,flush=True)
  time.sleep(4)
