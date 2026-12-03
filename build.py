s=open('page.html',encoding='utf8').read().replace('/*ENGINE*/',open('engine.js').read())
open('kahvehane-pisti.html','w').write(s)                      # claude.ai sayfası (çevrimdışı)
open('server/public/index.html','w').write('<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{padding:0}html,body{margin:0}[hidden]{display:none!important}</style>'+s.replace('/*ONLINE*/false','true')+'</body></html>')
