// Pişti kuralları (arayüzden bağımsız; online sürümde sunucuda da çalışır)
const Pisti = (() => {
  const SUITS = ['S','H','D','C'];
  const RANKS = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
  const team = p => p % 2;               // 0: sen + karşındaki, 1: sağ + sol

  function deck(){ const d=[]; for(const s of SUITS) for(const r of RANKS) d.push({r,s,id:r+s}); return d; }
  function shuffle(a, rnd=Math.random){ for(let i=a.length-1;i>0;i--){ const j=Math.floor(rnd()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }

  function newRound(dealer, rnd){
    const d = shuffle(deck(), rnd);
    const pile = d.splice(0,4);
    // Açılan kart vale olamaz: desteye geri karıştırılır
    while(pile[3].r==='J'){ const j=pile.pop(); d.splice(Math.floor((rnd||Math.random)()*(d.length+1)),0,j); pile.push(d.shift()); }
    const st = { deck:d, pile, hidden:3, hands:[[],[],[],[]], won:[[],[]], pisti:[0,0],
      turn:(dealer+1)%4, dealer, last:null, seen:[pile[3]], over:false, deals:0, leftover:null };
    deal(st); return st;
  }
  function deal(st){
    for(let k=0;k<4;k++) for(let i=1;i<=4;i++) st.hands[(st.dealer+i)%4].push(st.deck.shift());
    st.deals++;
  }
  function play(st, p, id){
    if(st.over || p!==st.turn) throw new Error('Sıra sende değil');
    const i = st.hands[p].findIndex(c=>c.id===id);
    if(i<0) throw new Error('Bu kart elde yok');
    const card = st.hands[p].splice(i,1)[0];
    const top = st.pile[st.pile.length-1];
    const res = { card, player:p, captured:null, pisti:0, dealt:false, leftover:null };
    const takes = top && (card.r===top.r || card.r==='J');
    st.seen.push(card);
    if(takes){
      if(st.pile.length===1 && card.r===top.r) res.pisti = card.r==='J' ? 20 : 10;
      res.captured = [...st.pile, card];
      st.won[team(p)].push(...res.captured);
      st.pisti[team(p)] += res.pisti;
      st.pile = []; st.hidden = 0; st.last = p;
    } else st.pile.push(card);
    st.turn = (p+1)%4;
    if(st.hands.every(h=>!h.length)){
      if(st.deck.length){ deal(st); res.dealt=true; }
      else {
        if(st.pile.length && st.last!==null){ res.leftover={team:team(st.last), cards:st.pile}; st.won[team(st.last)].push(...st.pile); st.pile=[]; st.hidden=0; }
        st.over = true;
      }
    }
    return res;
  }
  function score(st){
    return [0,1].map(t=>{
      const w = st.won[t];
      const r = { cards:w.length,
        aces:w.filter(c=>c.r==='A').length, jacks:w.filter(c=>c.r==='J').length,
        club2:w.some(c=>c.id==='2C')?2:0, diamond10:w.some(c=>c.id==='10D')?3:0,
        majority:w.length>26?3:0, pisti:st.pisti[t] };
      r.total = r.aces+r.jacks+r.club2+r.diamond10+r.majority+r.pisti; return r;
    });
  }
  const value = c => (c.r==='A'||c.r==='J'?1:0)+(c.id==='2C'?2:0)+(c.id==='10D'?3:0);

  // Bot yalnızca kendi elini ve masada görülen kartları kullanır
  function botChoose(st, p, rnd=Math.random){
    const h = st.hands[p], pile = st.pile, top = pile[pile.length-1];
    const pts = pile.reduce((a,c)=>a+value(c),0);
    if(top){
      const match = h.find(c=>c.r===top.r);
      if(match) return match.id;
      const j = h.find(c=>c.r==='J');
      if(j && (pts>0 || pile.length>=4)) return j.id;
    }
    const risk = c => {
      const unseen = 4 - st.seen.filter(x=>x.r===c.r).length - h.filter(x=>x.r===c.r).length;
      return unseen*(pile.length===0?4:1) + value(c)*3 + (c.r==='J'?20:0) + rnd();
    };
    return [...h].sort((a,b)=>risk(a)-risk(b))[0].id;
  }
  return { team, deck, shuffle, newRound, play, score, botChoose, value };
})();
if(typeof module!=='undefined') module.exports = Pisti;
