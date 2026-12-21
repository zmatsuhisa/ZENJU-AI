import time,json,urllib.request,urllib.error,urllib.parse,sys,os,re,html
UA={'User-Agent':'TravelBookletBuilder/1.0 (personal non-commercial; python-urllib)'}
def get(url):
  for i in range(6):
    try: return urllib.request.urlopen(urllib.request.Request(url,headers=UA)).read()
    except urllib.error.HTTPError as e:
      if e.code!=429: raise
      print('429 on',url[:70],flush=True); time.sleep(15*(i+1))
  raise SystemExit('gave up')
q={'cover':'Tegallalang rice terrace Bali','ubud':'Ubud Monkey Forest','tirta':'Tirta Empul temple','uluwatu':'Uluwatu temple cliff','kecak':'Kecak dance Uluwatu','tanahlot':'Tanah Lot sunset','seminyak':'Seminyak beach sunset','batur':'Mount Batur sunrise','kelingking':'Kelingking beach Nusa Penida','borobudur':'Borobudur stupa','prambanan':'Prambanan temple','jimbaran':'Jimbaran beach','malioboro':'Malioboro street Yogyakarta','nasigoreng':'Nasi goreng','lempuyang':'Pura Lempuyang gate'}
out=json.load(open('credits.json')) if os.path.exists('credits.json') else {}
for k,s in q.items():
  if os.path.exists(f'../img/{k}.jpg'): continue
  time.sleep(12)
  u='https://commons.wikimedia.org/w/api.php?'+urllib.parse.urlencode({'action':'query','generator':'search','gsrsearch':s,'gsrnamespace':6,'gsrlimit':15,'prop':'imageinfo','iiprop':'url|extmetadata|size','iiurlwidth':960,'format':'json'})
  d=json.loads(get(u))
  pages=sorted(d.get('query',{}).get('pages',{}).values(),key=lambda p:p.get('index',99))
  for p in pages:
    ii=p['imageinfo'][0]
    if ii['width']<ii['height']*1.05 or ii['width']<800: continue
    m=ii.get('extmetadata',{})
    art=re.sub('<[^>]+>','',html.unescape(m.get('Artist',{}).get('value','')) ).strip()
    lic=m.get('LicenseShortName',{}).get('value','')
    out[k]={'title':p['title'],'thumb':ii['thumburl'],'page':ii['descriptionurl'],'artist':art[:80],'license':lic}
    urllib.request.urlretrieve if False else None
    open(f'../img/{k}.jpg','wb').write(get(ii['thumburl']))
    break
  json.dump(out,open('credits.json','w'),ensure_ascii=False,indent=1);print(k,out.get(k,{}).get('title'),out.get(k,{}).get('license'))
json.dump(out,open('credits.json','w'),ensure_ascii=False,indent=1)
