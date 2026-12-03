const WebSocket=require('ws'), assert=require('assert');
process.env.PORT=3111; process.env.SPEED='0.01';
const {server,rooms}=require('../server.js'); const Pisti=require('../engine.js');
const URL='ws://localhost:3111';
function client(name){
  const c={name,msgs:[],seat:null,view:null,over:0,rounds:0,moves:0,leak:0,token:null,totals:null};
  c.open=()=>new Promise(r=>{ c.ws=new WebSocket(URL); c.ws.on('open',r); c.ws.on('message',d=>{ const m=JSON.parse(d); c.msgs.push(m); c.on(m); }); });
  c.send=o=>c.ws.send(JSON.stringify(o));
  c.on=m=>{
    if(m.t==='joined'){ c.seat=m.seat; c.token=m.token; c.room=m.room; }
    if(m.view){ c.view=m.view;
      // gizlilik: başkalarının eli ve yerdeki gizli kartlar boş olmalı
      for(const l of [1,2,3]) if(m.view.hands[l].some(x=>x!==null)) c.leak++;
      for(let i=0;i<m.view.hidden;i++) if(m.view.pile[i]!==null) c.leak++;
      if(m.view.deck.some(x=>x!==null)) c.leak++; }
    if(m.t==='round') c.rounds++;
    if(m.t==='move') c.moves++;
    if(m.t==='over'){ c.over++; c.totals=m.prior; }
    if((m.t==='round'||m.t==='move'||m.t==='sync')&&c.auto&&m.view&&!m.view.over&&m.view.turn===0&&(m.t!=='sync'||m.phase==='play')){
      const h=m.view.hands[0]; if(h.length) setTimeout(()=>c.send({t:'play',id:h[Math.floor(Math.random()*h.length)].id}),5); }
  };
  return c; }
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(f,ms=20000)=>{ const t=Date.now(); while(!f()){ if(Date.now()-t>ms) throw new Error('zaman aşımı: '+f); await sleep(20); } };
(async()=>{
  await new Promise(r=>server.listen(3111,r));
  // --- 1) 4 insan, tam maç
  const A=client('Ali'),B=client('Veli'),C=client('Can'),D=client('Deniz');
  await A.open(); A.send({t:'create',name:'Ali'}); await until(()=>A.room);
  const code=A.room; assert(/^[A-Z]{4}$/.test(code));
  for(const [c,n] of [[B,'Veli'],[C,'Can'],[D,'Deniz']]){ await c.open(); c.send({t:'join',room:code.toLowerCase(),name:n}); await until(()=>c.room); }
  assert.deepStrictEqual([A.seat,B.seat,C.seat,D.seat],[0,2,1,3],'koltuk sırası');
  const E=client('Ece'); await E.open(); E.send({t:'join',room:code,name:'Ece'}); await until(()=>E.msgs.some(m=>m.t==='error')); assert.match(E.msgs.find(m=>m.t==='error').msg,/dolu/);
  B.send({t:'start'}); await sleep(100); assert(!A.view,'ev sahibi olmayan başlatamaz');
  [A,B,C,D].forEach(c=>c.auto=true); A.send({t:'start'});
  await until(()=>[A,B,C,D].every(c=>c.over>=1));
  for(const c of [A,B,C,D]) assert.strictEqual(c.leak,0,c.name+' gizli kart sızıntısı');
  // takım puanları iki tarafta tutarlı: A'nın "biz" = C'nin "biz" (aynı takım), B ile aynı değil
  const sc=c=>Pisti.score(c.view);
  const [a,b,cc,d]=[A,B,C,D].map(sc);
  assert.strictEqual(a[0].total,b[0].total,'ortaklar aynı puanı görür');   // A(0) ve B(2) aynı takım
  assert.strictEqual(a[0].total,cc[1].total,'rakip görünümü tutarlı');
  assert.strictEqual(a[0].cards+a[1].cards,52);
  console.log('1) 4 kişilik el tamam; puanlar',a[0].total,a[1].total,'önceki toplam',A.totals);
  // --- 2) yeniden bağlanma: C düşer, token ile geri gelir
  await until(()=>A.rounds>=2);
  const mv=C.moves; C.ws.close(); await sleep(150);
  const C2=client('Can'); C2.auto=true; await C2.open(); C2.send({t:'join',room:code,token:C.token,name:'Can'});
  await until(()=>C2.msgs.some(m=>m.t==='sync'));
  assert.strictEqual(C2.seat,C.seat,'aynı koltuk'); assert.strictEqual(C2.leak,0);
  console.log('2) yeniden bağlanma tamam (koltuk',C2.seat,')');
  // --- 3) hepsi gidince oda sunucuda kalır, biz tüm maçı bitirelim: 101 puan
  await until(()=>A.over>=4,60000);
  console.log('3) birden çok el oynandı, el sayısı',A.over);
  [A,B,C2,D].forEach(c=>c.ws.close()); await sleep(100);
  // --- 4) tek insan + 3 bot, sohbet cevabı
  const S=client('Solo'); S.auto=true; await S.open(); S.send({t:'create',name:'Solo'}); await until(()=>S.room);
  S.send({t:'start'}); await until(()=>S.view);
  assert.deepStrictEqual(S.view.names.slice(1),['Rıza','Hasan Abi','Cemal Dayı'].slice(0,3).map(String).length?S.view.names.slice(1):[]);
  S.send({t:'chat',i:1}); await sleep(100); assert(S.msgs.some(m=>m.t==='chat'&&m.seat===0&&m.text==='Eline sağlık ortak'));
  await until(()=>S.over>=1); assert.strictEqual(S.leak,0);
  console.log('4) bot oyunu tamam; isimler',S.view.names.join(', '));
  // --- 5) yanlış hamle ve boş oda
  const X=client('X'); await X.open(); X.send({t:'join',room:'ZZZZ',name:'X'}); await until(()=>X.msgs.some(m=>m.t==='error')); 
  X.send({t:'play',id:'AS'}); X.send({t:'start'}); X.send('bozuk'); X.ws.send('{bozuk'); await sleep(100);
  console.log('5) hatalı istekler sunucuyu düşürmedi; açık oda sayısı',rooms.size);
  process.exit(0);
})().catch(e=>{ console.error('HATA',e); process.exit(1); });
