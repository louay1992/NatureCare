// Decorative DOM only. The bridge takes bounded numeric indices and progress,
// never a title, profile, reward value or other server-supplied markup.
export function mountGarden(box) {
/* Each instance owns its paint servers, including when several ranks are compared. */
const gardenMedal = (() => {
  let seq = 0;
  const colors = {
    rim:   ['#ffedab','#dea054','#ffefa0','#fffbd4','#c17b2d','#ffe799','#985119'],
    gold:  ['#fff8c4','#fed57a','#ca7a24','#ffe289','#fff7cc','#dfa445','#b0691e'],
    honey: ['#fffbdd','#ffe58c','#eeb03e','#bc631b'],
    jade:  ['#9de29d','#54b876','#118556','#00654d','#00382f'],
    lime:  ['#e7f696','#b7df58','#63b94b','#299049','#00634b'],
    pink:  ['#fff6f1','#ffd7d9','#ff9fb2','#d94d79','#981a53'],
    rose:  ['#ffdfec','#ffa1b5','#ec698c','#b72d5b','#771134'],
    gem:   ['#006855','#004b3f','#042f2b','#021e1b'],
    dew:   ['#f3ffff','#9cefe6','#31b6ac','#067973','#e1ffed']
  };
  return function gardenMedal(index, variant = 0) {
    const k = [0,1,2,3].includes(+index) ? +index : 0;
    const v = [0,1,2].includes(+variant) ? +variant : 0;
    const id = 'ncGm' + (++seq) + '-';
    const fill = c => colors[c] ? 'url(#' + id + c + ')' : c;
    const gradient = (name, stops) => {
      const axes = name === 'gold' ? 'x2="100%" y2="15%"' : 'x2="28%" y2="95%"';
      const bars = stops.map((c,i) => '<stop offset="'+i/(stops.length-1)+'" stop-color="'+c+'"/>').join('');
      return '<linearGradient id="'+id+name+'" '+axes+'>'+bars+'</linearGradient>';
    };
    const path = (d, c, line='none', weight=1, opacity=1) =>
      `<path d="${d}" fill="${fill(c)}" stroke="${fill(line)}" stroke-width="${weight}" opacity="${opacity}"/>`;
    const ball = (x,y,r,c,stroke='none',width=1) =>
      `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill(c)}" stroke="${fill(stroke)}" stroke-width="${width}"/>`;
    const transform = (attr, content) => `<g transform="${attr}">${content}</g>`;
    const pair = content => content + transform('translate(200 0) scale(-1 1)',content);
    const act = (motion, center, delay, content, style='') =>
      `<g class="ng-${motion}" style="transform-origin:${center};animation-delay:${delay}ms;${style}">${content}</g>`;
    const metal = (d,c='jade',w=2.8) => path(d,'none','#744324',w+1.5) + path(d,c,'rim',w);
    const glint = (x,y,r,delay) => transform(`translate(${x} ${y}) scale(${r/10})`,
      act('shine','0 0',delay,
        path('M0 -12Q1 -1 9 0Q1 1 0 12Q-1 1 -9 0Q-1 -1 0 -12Z','#fff2ab','#df9c38',1.25) + ball(0,0,2.4,'#fff')));
    const pearl = (x,y,r) => ball(x,y,r,'honey','#ac661b',1) + ball(x-r*.28,y-r*.35,r*.26,'#fffde4');
    const leaf = (x,y,angle,length,broad,c='jade') =>
      transform(`translate(${x} ${y}) rotate(${angle}) scale(${broad/24} ${length/46})`,
        metal('M0 0Q-24 -14 0 -46Q24 -14 0 0Z',c,1.8) +
        path('M0 0Q-17 -13 0 -41Z','#e7ffa5','none',1,.26) +
        path('M0 -1Q-1 -15 0 -36','none','#ffefa1',1.15,.88));
    let design = '';
    if (k === 0) {
      const left = metal('M85 123C26 131 28 82 12 57C49 58 100 59 85 123Z','jade',3.3) +
        path('M16 60Q76 58 83 118Q54 79 16 60Z','#cfff96','none',1,.35) +
        path('M27 67Q64 88 86 122M67 100Q60 96 48 94M55 88L51 78','none','#fff0a4',2.2);
      const right = metal('M108 101C90 53 131 30 180 19C168 51 185 107 108 101Z','lime',3.3) +
        path('M110 97Q93 53 176 22Q128 59 110 97Z','#f3ffb5','none',1,.45) +
        path('M163 34Q125 67 108 101M125 73L126 56M135 62L152 58','none','#fff7b2',2.4);
      const drop = metal('M68 13C62 26 52 33 53 41C55 59 81 59 83 41C84 32 73 25 68 13Z','dew',2.6) +
        path('M65 30Q54 40 62 44','none','#fff',3.2);
      const stem = metal('M94 160Q95 124 77 112Q87 112 94 124Q98 95 120 79Q98 107 105 153Z','gold',1.8);
      const foot = metal('M57 155Q96 140 143 155Q139 173 100 184Q69 177 57 155Z','jade',3.8) +
        path('M59 155Q99 172 141 155Q99 176 59 155Z','gold') +
        metal('M100 145L111 158L100 170L89 158Z','honey',2.3) + ball(98,155,2.6,'#fffbe0');
      design = act('seed','100px 166px',0,
        act(['stem','lift','stem'][v],'100px 155px',0,stem) +
        act(['open','dip','arrive'][v],'84px 118px',[190,0,85][v],left,'--ng-angle:42deg;--ng-x:-42px;') +
        act(['open','breeze','arrive'][v],'108px 98px',[310,30,190][v],right,'--ng-angle:-38deg;--ng-x:42px;') +
        act(v===1?'fall':'bud','68px 49px',v===1?10:510,drop) +
        act('bud','100px 158px',10,foot)) + glint(148,46,8,710);
    }
    if (k === 1) {
      const petal = metal('M100 108C87 85 49 69 67 34Q79 13 100 24Q124 13 135 36C151 69 114 87 100 108Z','pink',3.25) +
        path('M100 106Q98 46 100 28Q147 16 131 63Z','#db346a','none',1,.17) +
        path('M100 100Q83 80 75 54Q89 66 100 100M100 100Q119 76 123 53Q105 67 100 100','rose','none',1,.47) +
        path('M71 48Q71 28 90 28M100 90L100 55','none','#fff3dc',2.7,.85);
      let base = '', petals = '', heart = '';
      for(let j=0;j<5;j++) {
        const a = j * 72;
        const axis = `rotate(${a} 100 104)`;
        base += transform(`rotate(${a+36} 100 104)`,leaf(100,65,0,38,19,'honey'));
        petals += transform(axis,act(v===1 && (j===1||j===4)?'orbit':'bud','100px 104px',
          v===0?j*78:v===1?j*35:80,petal,`--ng-angle:${j===1?73:-73}deg;`));
      }
      for(let j=0;j<10;j++) heart += transform(`rotate(${j*36} 100 104)`,pearl(100,82,5.3));
      heart += ball(100,104,17,'gold','#974f28',1.4) + ball(100,104,13.3,'honey','#fff9bd',2) +
        path('M89 102L100 93L110 103L100 113Z','#fbc45d') + path('M89 102L100 93L100 103Z','#fff9ce');
      design = act('bloom','100px 104px',0,
        act('bud','100px 104px',65,base) + petals + act('bud','100px 104px',350,heart)) +
        glint(45,42,12,580) + glint(160,54,9,800);
    }
    if (k === 2) {
      let laurel = path('M101 157C30 156 5 75 64 35','none','#8f5121',5.7) +
        path('M101 157C30 156 5 75 64 35','none','gold',3.9);
      const branch = [
        [80,154,-86,43,23],[74,151,-21,31,17],
        [59,143,-72,43,23],[54,139,-9,34,19],
        [42,126,-50,42,22],[38,118,12,34,18],
        [32,103,-32,41,23],[31,93,35,31,17],
        [32,76,-18,39,20],[35,68,46,32,17],
        [43,57,9,33,18],[49,49,56,30,16],[57,41,43,36,19]
      ];
      branch.forEach(([x,y,a,l,b],i) => {
        laurel += act('bud',`${x}px ${y}px`,v===1?55*i:50+(i%3)*55,leaf(x,y,a,l,b,i%2?'lime':'jade'));
      });
      laurel += pearl(20,81,3.8)+pearl(41,36,3.2)+pearl(25,126,4.2);
      const tulipStem = path('M100 153L100.1 100','none','gold',5.5) +
        pair(metal('M100 141Q78 139 71 107Q95 114 100 141Z','jade',2.1) +
        path('M98 140L78 116','none','#fff095',1.6));
      const tulip = metal('M100 112Q49 87 100 36Q151 87 100 112Z','pink',2.6) +
        metal('M100 111C75 111 64 89 68 55Q117 66 100 111Z','pink',2.7) +
        metal('M96 111C89 93 105 65 132 55Q138 111 96 111Z','rose',2.7) +
        path('M72 63Q81 69 83 77M101 98Q108 78 123 68','none','#fff6cf',2.4);
      const ribbon = pair(metal('M100 160Q89 177 64 185L66 175L54 171Q81 170 92 155Z','gold',1.8) +
        metal('M99 156Q68 130 69 161Q75 171 99 161Z','honey',2.2) +
        path('M97 158Q69 148 76 161Z','#a85a20')) + pearl(100,158,9);
      design = act(v===2?'seal':'lift','100px 100px',0,
        pair(act(v===0?'fan':'lift','100px 155px',0,laurel)) +
        act('stem','100px 151px',130,tulipStem) + act('bud','100px 109px',275,tulip) +
        act('bud','100px 158px',465,ribbon)) + glint(100,19,9,585);
    }
    if (k === 3) {
      const body = metal('M100 25Q138 48 179 49C180 120 151 166 100 189C49 166 20 120 21 49Q62 48 100 25Z','gold',3.3) +
        metal('M100 36Q126 54 169 57C167 118 145 153 100 177C55 153 33 118 31 57Q74 54 100 36Z','gem',2.5) +
        path('M100 36L100 177Q37 141 32 57Q78 52 100 36Z','#5ee9be','none',1,.11) +
        path('M100 47Q128 62 160 64Q157 137 100 168Q43 137 40 64Q72 62 100 47Z','none','#d2a153',1.5) +
        pair(pearl(37,111,3.2) + pearl(30,81,2.8) + pearl(53,142,3.2)) +
        (typeof document!=='undefined' && document.getElementById('flower')
          ? ball(100,153,13,'#045041','rim',2.4) + '<svg x="88" y="141" width="24" height="24" viewBox="0 0 1000 1000"><use href="#flower"/></svg>'
          : metal('M100 142L109 153L100 164L91 153Z','lime',2.6));
      const crown = metal('M49 23Q73 51 81 23Q92 47 100 13Q108 47 119 23Q127 51 151 23L139 61Q100 56 61 61Z','gold',2.7) +
        pair(path('M57 34L75 46L64 53Z','#b56722') + pearl(49,23,5.3) + pearl(81,23,3.3)) +
        metal('M60 54Q100 46 140 54L139 63Q100 58 61 63Z','honey',2.1) +
        metal('M100 37L110 49L100 60L90 49Z','jade',2.6) + ball(99,45,2,'#eeffc0') + pearl(100,12,5.8);
      const centerFlower = metal('M100 134Q62 110 100 70Q138 110 100 134Z','honey',2.6) +
        path('M100 75Q65 113 100 128Z','#fff8ae') + path('M100 75L100 123','none','#dc973a',1.5);
      const sideFlowers = metal('M98 134Q57 128 59 87Q95 94 98 134Z','gold',2) +
        path('M63 92L96 130Q89 99 63 92Z','#fff2b0') +
        metal('M100 135Q75 142 52 114Q84 108 100 135Z','honey',2) +
        path('M57 116L98 134Q83 114 57 116Z','#fff7bd');
      const lotus = act('bud','100px 135px',210,centerFlower) +
        pair(act(['fan','gather','sweep'][v],'100px 133px',320,sideFlowers)) +
        act('bud','100px 121px',490,metal('M100 134Q82 117 100 102Q118 117 100 134Z','honey',2));
      design = act('lift','100px 100px',0,body) + lotus +
        act(['crown','inscribe','bud'][v],'100px 56px',485,crown) +
        glint(140,46,10,805) + glint(61,101,7,640);
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" class="ncGem ng-k${k} ng-v${v}" viewBox="0 0 200 200" width="100%" height="100%" fill="none" stroke-linejoin="round" stroke-linecap="round" focusable="false" aria-hidden="true"><defs>${Object.entries(colors).filter(([name])=>design.includes('#'+id+name+')')).map(([name,stops]) => gradient(name,stops)).join('')}</defs>${design}</svg>`;
  };
})();

;
/* A layered vector landscape. The foreground and all plants live in the same 400 by 180 coordinates. */
function ncValley(id) {
  let seed=76222;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647), repeat=(n,make)=>Array.from({length:n},(_,i)=>make(i)).join(''),rnd=n=>+n.toFixed(1);
  function paint(name,colors,radial=false) {
    const tag=radial?'radialGradient':'linearGradient';
    return '<'+tag+' id="'+id+name+'" '+(radial?'':'x2="0" y2="1"')+'>'+colors.map((c,i)=>'<stop offset="'+i/(colors.length-1)+'" stop-color="#'+c.slice(0,6)+'" stop-opacity="'+(c.length>6?parseInt(c.slice(6),16)/255:1)+'"/>').join('')+'</'+tag+'>';
  }
  const pops=['#fdefc9','#ffcbad','#fffdf1','#ffb29f','#ffecaa','#f1f0cc','#fffcee'];
  const gradients=[
    paint('sky',['c9e6e1','fff4d8','ffe3b6','e6efd3']),paint('sun',['fffce1','fff8d5be','ffedba00'],true),
    paint('distant',['b6d2c5','f6edcc']),paint('hill',['80b599','e7efb5']),paint('lake',['ffefbb','b0d7bc','84c9bd']),
    paint('slope',['b1cb76','468872']),paint('lawn',['c7d786','79ae6e','2b7459']),paint('edge',['fffdf300','fdfcf9']),
    paint('mist',['fff1d2','fff0c800'],true),paint('glow',['fff9b7','ffffd59c','f8e98e00'],true)
  ].join('');
  const g=k=>'url(#'+id+k+')';
  const forest=(x,y,n,gap,col,ht)=>'<g fill="'+col+'">'+repeat(n,i=>{
    const h=rnd((.32+rand()*.78)*ht),xx=rnd(x+i*gap+rand()*2), yy=rnd(y+Math.sin(i*.25)*3+rand()*4);
    return '<path d="M'+xx+' '+yy+'q-'+rnd(h*.17)+' -'+rnd(.18*h)+' 0 -'+h+'q'+rnd(.2*h)+' '+rnd(.7*h)+' '+rnd(h*.05)+' '+h+'"/>';
  })+'</g>';
  const corner=(x,mir)=>`<g transform="translate(${x} 165) scale(${mir} 1)">${repeat(10,j=>{
    const h=rnd(13+rand()*57); rand(); // Preserve the seeded spacing of the original illustration.
    const c=['#2d7057','#539269','#659f62','#44815a'][j%4];
    return `<g transform="translate(${rnd(rand()*13-5)} 0) rotate(${rnd(rand()*42-3)})"><path d="M0 0q-4 -${rnd(h*.55)} 0 -${h}" stroke="${c}" stroke-width="1" fill="none"/>${repeat(6,i=>`<path d="M-1 -${rnd(h*(.28+i*.123))}q${i%2?-6:6} 0 ${i%2?-8:8} -10q${i%2?7:-7} 2 ${i%2?8:-8} 10" fill="${c}"/>`)}</g>`;
  })}</g>`;
  const field=repeat(185,j=>{
     let x=rnd(rand()*410-5),y=rnd(141+rand()*28),h=rnd(rand()*(4+(y-141)*.48)+1.4),w=rnd(rand()*12-6),b=j%5===0;
     let palette=['#44845a','#3e875d','#afd16e','#f6e68e','#6b9b5b','#98c973'];
     return `<path d="M${x} ${y}q${w/2} -${rnd(h*.32)} ${w} -${h}q${rnd(-w-.3)} ${rnd(h*.55)} ${-w-1.6} ${h}" fill="${palette[j%6]}"/>`+(b?`<circle cx="${rnd(x+w)}" cy="${rnd(y-h)}" r="${rnd(.65+rand()*1.1)}" fill="${pops[j%7]}"/>`:'');
  });
  const bouquet=(x,y,s)=>`<g transform="translate(${x} ${y}) scale(${s})">${repeat(8,j=>{
    let xx=rnd(rand()*24-12), yy=rnd(rand()*-17-2), z=rnd(rand()*.7+.4);
    return `<path d="M0 4 Q${rnd(xx*.45)} ${rnd(yy*.65)} ${xx} ${yy}" fill="none" stroke="#548656"/><g transform="translate(${xx} ${yy}) scale(${z})" fill="${pops[j%7]}"><path d="M0 0C-8 -7 2 -7 0 0C1 -8 8 -4 0 0C7 -2 6 6 0 0C4 7 -5 6 0 0C-7 5 -8 -2 0 0"/><circle r="1.2" fill="#d99025"/></g>`;
  })}</g>`;
  const far= `<defs>${gradients}</defs>
  <rect width="400" height="180" fill="${g('sky')}"/>
  <ellipse cx="288" cy="51" rx="162" ry="101" fill="${g('sun')}"/>
  <g fill="#fffcda"><circle cx="301" cy="42" r="18"/><circle cx="301" cy="42" r="25" opacity=".21"/><circle cx="301" cy="42" r="32" opacity=".14"/></g>
  <g fill="#fffcf2" opacity=".55"><path d="M0 24q20 2 32 -2q10 -4 18 2t31 3q18 -1 30 3H0M268 54q15 -3 25 -2t25 -2q11 -5 18 -4t35 -1l29 -5v14zM191 48q10 -4 20 -3q12 -10 23 -4q11 6 15 7z"/></g>
  <g stroke="#466e64" stroke-width="1.35" stroke-linecap="round" fill="none" opacity=".73"><path d="M353 34q4 -2 6 2q2 -5 6 -5M368 24q3 0 5 3q2 -4 5 -4M345 27q2 -1 4 2q1 -3 3 -3"/></g>
  <path d="M0 63Q18 49 34 58Q69 69 83 63Q111 46 142 62Q185 86 205 79Q216 76 235 80Q265 70 282 75Q296 79 303 74Q346 51 363 61Q390 68 400 55V149H0Z" fill="${g('distant')}" opacity=".79"/>
  <path d="M0 80Q50 65 88 82T183 86Q214 74 245 88Q286 104 312 85T400 79V130H0Z" fill="${g('hill')}" opacity=".57"/>
  <path d="M0 75Q42 102 104 96T191 102Q267 112 316 97Q378 71 400 77V129H0Z" fill="${g('hill')}"/>
  ${forest(8,99,30,4,'#85ad88',17)}${forest(328,97,19,4,'#75a38b',23)}
  <path d="M0 83C40 81 50 102 126 102C178 103 184 112 244 111C289 109 339 103 400 85V137H0Z" fill="#8bb792"/>
  <path d="M0 108Q30 113 400 109V153H0Z" fill="${g('lake')}"/>
  ${repeat(34,i=>`<rect x="${rnd(108+rand()*240)}" y="${rnd(111+rand()*23)}" width="${rnd(rand()*37)}" height=".9" fill="#fffce9" opacity=".6"/>`)}
  <ellipse cx="292" cy="107" rx="85" ry="45" fill="${g('mist')}" opacity=".6"/>
  <path d="M0 93C58 88 69 105 93 111Q112 116 159 120Q180 123 206 130H0Z" fill="${g('slope')}"/>
  <path d="M400 94Q371 100 336 119T264 134H400Z" fill="${g('slope')}"/>
  <path d="M0 115C108 111 109 142 233 137C339 135 383 107 400 111V180H0Z" fill="${g('lawn')}"/>
  ${repeat(71,i=>`<ellipse cx="${rnd(rand()*400)}" cy="${rnd(rand()*12+132)}" rx="${rnd(rand()*1.6+.5)}" ry=".84" fill="${pops[i%7]}" opacity=".85"/>`)}
  <path d="M0 134Q107 126 184 146Q283 155 400 127V180H0Z" fill="${g('lawn')}" opacity=".84"/>
  ${corner(0,1)}${corner(400,-1)}
  <g opacity=".86">${field}</g>`;
  const near=`<g>${[[8,161,1.35],[26,161,.92],[79,161,.72],[107,162,1.02],[182,166,.91],[226,161,.8],[308,167,1],[379,164,1.1],[396,165,1.6]].map(p=>bouquet(...p)).join('')}</g><path fill="${g('edge')}" d="M0 150H400V180H0Z"/>`;
  return {far,near};
}
;
/* Blades, petals and stamens are separate moving parts, anchored on the stem. */
function gardenArt(prefix) {
  const N=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join(''), g=k=>'url(#'+prefix+'f'+k+')', r=n=>+n.toFixed(2);
  const defs='<defs>'+Object.entries({
    leaf:['c6e685','7db44f','388047','104e3a'], leaf2:['8ed87d','3b9c5e','16714d','054335'], vein:['faf6a6','9ecc6e','458448'],
    stem:['23663c','96bd4c','377f48','134839'],
    dew:['e8fafa','78d5ce','228581','b7eedc'],ivory:['ffffff','fffcf1','fdf0dc','e7af60'],pom:['fff792','efb534','a65712'],
    blush:['fff4f1','ffbcc5','ee7588','a21949'], pink:['ffd0c9','ff8697','e54164','951c45'], silk:['fff9ed','ffcccc','ff8c90','cf365e'], deep:['ff91a3','e84465','b7204f','93123d'],
    flame:['fff2c3','ffce7e','ff945a','c45a21'], sun:['fffef0','ffdd87','ed8f27','a55e14'],gem:['ffc78f','f57672','b44052','6e1640']
  }).map(([k,a])=>'<linearGradient id="'+prefix+'f'+k+'" x1="0" x2="'+(k==='stem'?1:.27)+'" y1="0" y2="'+(k==='stem'?0:1)+'">'+a.map((c,i)=>'<stop offset="'+i/(a.length-1)+'" stop-color="#'+c+'"/>').join('')+'</linearGradient>').join('')+'</defs>';
  const T=(t,c)=>'<g transform="'+t+'">'+c+'</g>',path=(d,fill,s='',w=.65,more='')=>'<path d="'+d+'" fill="'+fill+'" '+(s?'stroke="'+s+'" stroke-width="'+w+'"':'')+' '+more+'/>',dot=(x,y,n,f)=>'<circle cx="'+x+'" cy="'+y+'" r="'+n+'" fill="'+f+'"/>',pos=(x,y,svg)=>T('translate('+x+' '+y+')',svg);
  const crystal=(x,y,s,color='#fff9bb')=>T('translate('+x+' '+y+') scale('+s+')',path('M0 -7Q.9 -.8 5 0Q1 1 0 7Q-1 1 -5 0Q-.9 -.8 0 -7',color,'#f3bb52',.6));
  const move=(type,ms,body,more='')=>'<g class="l'+type+'" style="--d:'+ms+'ms;'+more+'">'+body+'</g>';
  const dew=(x,y,s=1)=>T('translate('+x+' '+y+') scale('+s+')',dot(0,0,2.4,g('dew'))+dot(-.7,-.85,.85,'white'));
  function leaf(x,y,side,k,tint,angle,ms,long=false){
    let shape=long?'M0 0C11 -17 13 -39 31 -48C30 -37 38 -13 0 0':'M0 0C4 -23 23 -18 36 -29C32 -6 21 3 0 0';
    let body=path(shape,g(tint?'leaf':'leaf2'),'#205e39',.5)+path(long?'M1 -1C21 -24 22 -32 29 -44C20 -28 19 -23 1 -1':'M1 -1Q20 -10 32 -24Q22 -11 1 -1',g('vein'),'#bdd478',.75)
      +path(long?'M3 -3Q23 -17 30 -43Q30 -17 3 -3':'M1 -1Q24 -7 33 -24Q25 -5 1 -1','#093424','',0,'opacity=".15"');
    return T('translate('+x+' '+y+') scale('+(k*side)+' '+k+') rotate('+angle+')',move('Leaf',ms,body));
  }
  function disk(size){
    return T('scale('+(size/10)+')',dot(0,0,10,g('pom'))+N(31,j=>{
      let a=j*2.3999,rad=Math.sqrt(j/30)*8.6;
      return dot(r(Math.cos(a)*rad),r(Math.sin(a)*rad),j%3===0?1.32:1.04,['#ffeb79','#b15e16','#ffe886','#ef9c23','#fff5a6'][j%5])
    }));
  }
  function daisy(){
    let b=N(15,i=>T('rotate('+i*24+') scale(1 '+(.88+(i*11%5)*.045)+')',move('Petal',240+i*18,
     path('M0 0C-6 -9 -7 -28 -1 -30Q7 -31 5 -19Q4 -6 0 0',g('ivory'),'#b6a578',.76)+path('M-3 -23Q-1 -8 0 -5Q-1 -11 -3 -23','#d9b052'))));
    return T('rotate(-10) scale(1 .96)',b+move('Open',365,disk(10.3)));
  }
  function cherry(){
    const petal=path('M0 0C-13 -2 -23 -25 -12 -30Q-5 -34 0 -29Q5 -35 11 -31C23 -26 15 -7 0 0',g('blush'),'#c85464',.68)+path('M0 -1Q-1 -14 -10 -24Q-2 -18 0 -1M1 -2Q1 -13 10 -24Q2 -17 1 -2M0 -1L0 -22L2 -7','#fff2d6','',0,'opacity=".57"');
    return T('rotate(10)',N(5,i=>T('rotate('+72*i+')',move('Petal',240+i*55,petal)))+move('Open',455,N(14,i=>T('rotate('+i*25.71+')',path('M0 -3L0 -12','none','#fce098',.93)+dot(0,-12,1.35,'#ffd956')))+disk(7.5)));
  }
  function tulip(){
    let outer=path('M0 24C-8 22 -30 20 -30 -21Q-11 -18 0 11Z',g('pink'),'#ce4558')+path('M-28 -18Q-21 7 -6 18Q-24 8 -28 -18','#ffc6ac');
    let mid=path('M0 23C-16 20 -28 -1 -17 -28C2 -20 11 2 0 23',g('silk'),'#de5367')+path('M-16 -23C-18 -9 -12 8 -4 15Q-14 3 -16 -23','#fff3df');
    let front=path('M0 25C-22 24 -29 7 -27 -14C-9 5 -4 -6 0 25',g('pink'),'#d9425a')+path('M-25 -9Q-19 8 -6 17Q-20 11 -25 -9','#ffa88f');
    const mirror=(s)=>s+T('scale(-1 1)',s);
    const open=(ms,svg)=>move('Tulip',ms,svg);
    return T('rotate(-6)',open(225,path('M0 22C-18 17 -16 -20 -1 -34C16 -20 17 10 0 22',g('deep'),'#b8284f'))+mirror(open(335,outer))+mirror(open(265,mid))+open(380,path('M0 24Q-25 3 0 -21Q25 3 0 24',g('blush'),'#ef6c80'))+mirror(open(450,front))+
        open(480,path('M0 25C-11 20 -15 4 -8 -9Q11 -2 6 22Z',g('silk'),'#ec6376')+path('M-1 25Q-5 5 17 -10Q23 19 -1 25',g('pink'),'#e14766')+path('M0 22Q7 6 15 -4Q9 9 0 22','#ffe5cc'))+dew(-16,1,.95));
  }
  function crown(){
    const ring=(n,sz,phase,c,delay)=>N(n,i=>T('rotate('+(360*i/n+phase)+') scale('+sz+')',move('Petal',delay+i*19,path('M0 0Q-16 -16 0 -38Q15 -16 0 0',g(c),'#be722d',.87)+path('M0 -6L0 -32L2 -7Z','#fff2c7'))));
    return ring(12,1,0,'sun',150)+ring(12,.81,15,'flame',292)+ring(8,.58,0,'sun',400)+move('Open',450,disk(10.5));
  }
  const gleam=(i)=>N(10,j=>{let a=j*.628+1.6;return move('Burst',j*28,crystal(0,0,j%2?1:.6),'--dx:'+r(Math.sin(a)*(32+i*4))+'px;--dy:'+r(Math.cos(a)*(29+i*3))+'px')});
  function plant(i){
    let h=[76,87,102,105][i],s=i%2?1:-1,tx=s*4;
    let stem=path('M-2.6 0Q'+(-s*5-3)+' -'+h*.58+' '+(tx-1.6)+' -'+h+'H'+(tx+1.6)+'Q'+(-s*5+2)+' -'+h*.58+' 2.5 0',g('stem'),'#236a42',.58);
    let leaves=i===2?leaf(-2,-3,-1,1.15,0,-6,190,true)+leaf(1,-12,1,1.18,1,8,270,true)+leaf(0,-30,-1,.88,1,-10,320,true)+leaf(1,-50,1,.93,0,5,385,true):
    N(5,j=>leaf(0,-r(.06*h+j*.135*h),s*(j%2?-1:1),[.74,.94,.85,.79,.64][j],(j%3===0),[19,7,15,0,-4][j],150+j*50));
    const head=[daisy,cherry,tulip,crown][i]();
    const glow=i===2?pos(tx,-h,'<circle r="49" fill="url(#'+prefix+'glow)"/><circle r="37" fill="none" stroke="#fff4b1" stroke-width="1.25" opacity=".8"/>'+crystal(28,-24,1.16)+crystal(-34,-8,.92)+crystal(-21,-32,.56)+crystal(35,14,.62)):'';
    return '<g class="lFx" data-plant="'+i+'">'+glow+'<g class="lRise">'+stem+leaves+(i===2?dew(-24,-40):'')+'</g>'+pos(tx,-h,'<g class="lHead">'+head+'</g><g class="lSparks">'+gleam(i)+'</g>')+'</g>';
  }
  function sprout(p){
    let h=r(106*Math.min(1,.06+1.44*p)),tx=r(4*p),life=Math.min(1,p/.07),base='<ellipse cy="-2" rx="6" ry="3" fill="#94642d"/>';
    const stalk=path('M0 0q-6 -'+r(.6*h)+' '+tx+' -'+h,'none','#236743',4,'stroke-linecap="round"')+path('M.65 0q-6 -'+r(.6*h)+' '+tx+' -'+h,'none','#a6c45c',1);
    const bud=p<.625?'':T('translate('+tx+' -'+h+') scale('+r(.4+.56*((p-.625)/.375))+')',path('M0 8Q-29 -7 0 -34Q26 -7 0 8',g('sun'),'#eaa43b',.8)+path('M0 8Q-13 6 -17 -17Q-3 -9 0 8Q5 -9 15 -14Q12 6 0 8',g('leaf'),'#34743e'));
    return '<g class="gNewSprout">'+(p<=.005?base:stalk+
      leaf(-2,-h*.35,-1,r(.56*life),false,13,300)+leaf(-1,-h*.58,1,r(.65*life),true,1,380)+
      N(3,j=>p<.21+j*.12?'':leaf(-1,-h*(j*.16+.32),j%2?-1:1,r(.76*Math.min(1,(p-.21-j*.12)*7)),j%2,-3,200))+bud+(p>.045?dew(10,-h*.58-12,.87):''))+'</g>';
  }
  const butterfly=T('translate(203 40) rotate(-23)','<g class="nButterfly">'+N(2,i=>T('scale('+(i?-1:1)+' 1)','<g class="nWing">'+path('M0 1C-5 -14 -21 -16 -14 -4Q-10 3 0 1Q-11 0 -8 7Q-4 12 0 1',g('flame'),'#975400',1)+path('M-2 0L-13 -8L-5 0M-2 0L-8 5L-4 1','#fff4ba')+'</g>'))+path('M0 6V-4M0 -3L-2 -6M0 -3L3 -6','none','#7a4516',1.45)+'</g>');
  const valley=ncValley(prefix);
  const draw=(active,percent)=>'<svg viewBox="0 0 400 180" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" class="ncValley">'+defs+valley.far+N(4,i=>pos(350-i*100,157,'<ellipse rx="23" ry="4" fill="#154e384d"/><g class="nPlot nPlot'+(i<=active?'Open':'Waiting')+'" style="--shift:'+i*78+'ms">'+(i<=active?plant(i):'<g class="nGhost">'+plant(i)+'</g>'+(i===active+1?'<g data-sprig>'+sprout(percent)+'</g>':''))+'</g>'))+valley.near+butterfly+'</svg>';
  return {draw,plant,sprout};
}

const id="tier"+Math.floor(Math.random()*1e8);
const valley=gardenArt(id);
const sheet=document.createElement("style");
sheet.textContent=".ncGem {display:block;isolation:isolate;overflow:visible;pointer-events:none;filter:drop-shadow(0 1px 1px #35190629) drop-shadow(0 3px 4px #2b1d0f18)}\n.ncGem g[class^=\"ng-\"] {transform-box:view-box;animation-fill-mode:both;animation-duration:.61s;animation-timing-function:cubic-bezier(.17,.76,.26,1)}\n.ncGem .ng-lift {animation-name:ngLift}\n.ncGem .ng-stem {animation-name:ngStem}\n.ncGem .ng-bud {animation-name:ngBud}\n.ncGem .ng-open {animation-name:ngOpen}\n.ncGem .ng-arrive {animation-name:ngArrive}\n.ncGem .ng-orbit {animation-name:ngOrbit}\n.ncGem .ng-fan {animation-name:ngFan}\n.ncGem .ng-sweep {animation-name:ngSweep}\n.ncGem .ng-crown {animation-name:ngCrown}\n.ncGem g.ng-shine {animation-name:ngShine;animation-duration:.56s}\n.ncGem g.ng-dip {animation-name:ngDip;animation-duration:1s}\n.ncGem g.ng-breeze {animation-name:ngBreeze;animation-duration:.93s}\n.ncGem g.ng-fall {animation-name:ngFall;animation-duration:.98s;animation-timing-function:ease-in-out}\n.ncGem g.ng-seal {animation-name:ngSeal;animation-duration:1s}\n.ncGem.ng-v1 .ng-bloom {animation-name:ngTurn;animation-duration:1.04s}\n.ncGem.ng-v2 .ng-bloom {animation-name:ngAwake;animation-duration:1.08s}\n.ncGem.ng-v1.ng-k3 .ng-lift {animation-name:ngSeal;animation-duration:.89s}\n.ncGem.ng-v2.ng-k3 .ng-bud {animation-duration:.81s}\n.ncGem.ng-v2.ng-k0 .ng-seed {animation-name:ngBreeze;animation-duration:1.2s}\n@keyframes ngLift {from{opacity:0;transform:translateY(12px) scale(.8)}to{opacity:1;transform:none}}\n@keyframes ngStem {from{opacity:0;transform:scale(.62,.15)}to{opacity:1;transform:none}}\n@keyframes ngBud {0%{opacity:0;transform:scale(.21)}68%{opacity:1;transform:scale(1.05)}100%{opacity:1;transform:none}}\n@keyframes ngOpen {0%{opacity:0;transform:rotate(var(--ng-angle)) scale(.17)}70%{opacity:1;transform:rotate(-3deg) scale(1.04)}100%{opacity:1;transform:none}}\n@keyframes ngArrive {from{opacity:0;transform:translate(var(--ng-x),var(--ng-y,5px)) scale(.66)}to{opacity:1;transform:none}}\n@keyframes ngOrbit {from{opacity:0;transform:rotate(var(--ng-angle)) scale(.44)}to{opacity:1;transform:none}}\n@keyframes ngFan {0%{opacity:0;transform:rotate(34deg) scale(.6)}70%{opacity:1;transform:rotate(-2deg)}100%{opacity:1;transform:none}}\n@keyframes ngSweep {0%{opacity:0;transform:rotate(18deg)}55%{opacity:1;transform:rotate(-14deg)}100%{opacity:1;transform:none}}\n@keyframes ngCrown {0%{opacity:0;transform:translateY(-29px) scale(.8)}60%{opacity:1;transform:translateY(3px)}100%{opacity:1;transform:none}}\n@keyframes ngShine {0%{opacity:0;transform:rotate(-28deg) scale(.2)}44%{opacity:1;transform:rotate(6deg) scale(1.26)}100%{opacity:1;transform:none}}\n@keyframes ngDip {0%,30%{transform:none}47%{transform:rotate(-8deg)}74%{transform:rotate(3deg)}100%{transform:none}}\n@keyframes ngBreeze {0%{transform:rotate(-8deg)}45%{transform:rotate(5deg)}80%{transform:rotate(-2deg)}100%{transform:none}}\n@keyframes ngFall {0%{opacity:0;transform:translateY(-19px) scale(.35)}40%{opacity:1;transform:translateY(12px)}66%{transform:translateY(-3px)}100%{opacity:1;transform:none}}\n@keyframes ngSeal {0%{opacity:0;transform:scale(.72) rotate(-17deg)}66%{opacity:1;transform:scale(1.03) rotate(2deg)}100%{opacity:1;transform:none}}\n@keyframes ngTurn {0%{transform:rotate(-33deg)}100%{transform:none}}\n@keyframes ngAwake {0%{opacity:0;transform:scale(.5)}58%{opacity:1;transform:scale(1.055)}100%{opacity:1;transform:none}}\n.garden-quiet .ncGem g, .ncGem.garden-quiet g {animation:none!important}\n@media (prefers-reduced-motion: reduce){.ncGem g{animation:none!important}}\n.ncGem .ng-gather {animation-name:ngGather}\n.ncGem .ng-inscribe {animation-name:ngInscribe}\n@keyframes ngGather {0%{opacity:0;transform:translate(-28px,6px) scale(.8) rotate(-23deg)}100%{opacity:1;transform:none}}\n@keyframes ngInscribe {0%{opacity:0;clip-path:inset(0 76% 0 0)}45%{opacity:1}100%{opacity:1;clip-path:inset(0)}}\n\n.gardenMain{display:grid;gap:14px;min-width:0;grid-template-columns:100%}\n.gHero.scene{padding:14px 18px;width:100%;display:block}.gHero.scene .copy{width:60%;gap:3px;min-height:119px}.gHero.scene .artwork{width:49%;left:-2%;mask-image:linear-gradient(90deg,black 73%,transparent 100%),linear-gradient(0deg,#000 87%,transparent);mask-composite:intersect}\n.gHero .glint{animation-iteration-count:1;animation-duration:2s;animation-delay:.15s!important;opacity:.76}.gHero .kicker{font-size:12px}.gHero .sub{font-size:13px}.gHero .sub bdi{font-size:16px;font-weight:bold}.gName{display:flex;align-items:center;gap:8px;font-size:25px;line-height:1.55}.gMini{display:block;width:60px;height:60px}.rArt.homeRank{aspect-ratio:1}.gHero .ncGem{filter:drop-shadow(0 3px 4px #0005)}\n.gCard{background:#fff;border-radius:22px;border:1px solid #e3e5dc;overflow:hidden;box-shadow:0 6px 12px #20332106}.gTitle,.gNext,.gScenesHead,.gSimFoot,.gEnds{display:flex;align-items:center;justify-content:space-between;gap:6px}\n.gTitle{padding:9px 16px 8px}.gTitle h3{font-size:17px}.gTest{font-size:12px;display:inline-flex;align-items:center;gap:5px;font-weight:700;min-height:42px;padding:0 10px;position:relative;color:#835118;isolation:isolate}\n.gTest:before{content:\"\";position:absolute;inset:5px 0;background:#fff2d6;border-radius:26px;z-index:-1}.gTest svg{fill:#ab7528;stroke-width:1}\n.gMap{background:#fdfcf9;position:relative}.ncValley{display:block;width:100%;height:auto;pointer-events:none}.gPlots{position:absolute;inset:0;display:grid;grid-template-columns:repeat(4,1fr);align-items:stretch}\n.gMap:after{content:'';display:block;height:53px}.gPlot{position:relative;display:flex;align-items:center;flex-direction:column;justify-content:flex-end;gap:2px;padding:0 0 7px;font-size:14px;line-height:1.55;min-width:0}\n.gPlot:focus-visible{outline-offset:-3px;border-radius:12px}.gPlot>span{display:inline-flex;gap:2px;align-items:center;justify-content:center;height:22px;font-size:11px;color:#4f6b60}.gPlot>span svg{color:#107353;stroke-width:2.5}\n.gPlot.p2{color:#025542}.gPlot.p2 span{background:#006450;color:white;padding:1px 9px;border-radius:16px;font-weight:700;gap:4px}.gPlot.p2 span svg{color:#ffdc89;fill:#ffdc89;stroke-width:1}.gPlot.p3 span{color:#83541f}.gPlot.p3 svg{color:#aa6c1f}\n.gFoot{padding:12px 16px 0}.gNext{font-size:13px;line-height:1.65}.gNext svg{stroke:#956822;fill:#f4d893;stroke-width:1.5}.gNext strong{color:#005d49}.gMeter{height:7px;position:relative;background:#e4ede8;border-radius:12px;margin:12px 1px 7px}.gMeter i{display:block;background:linear-gradient(90deg,#38a981,#005b4a);height:100%;position:relative;border-radius:inherit;animation:fill 850ms ease-out both;transform-origin:right}\n.gMeter i:after{content:'';position:absolute;left:-5px;top:-3px;width:9px;height:9px;border-radius:100%;border:2px solid #fff;background:#128162;box-shadow:0 0 0 1px #36947b77,0 1px 3px #105c442f}\n.gCard details summary{list-style:none;display:flex;align-items:center;justify-content:space-between;cursor:pointer;font-size:12px;min-height:44px;font-weight:700;color:#32584f}.gCard details summary::-webkit-details-marker{display:none}.gCard details summary svg{transition:.28s}.gCard details[open] svg{transform:rotate(180deg)}.gCard details p{font-size:12px;line-height:1.85;margin:0 0 10px;color:#405a51}\n.gActions{display:grid;gap:10px}.gActions .btn{min-height:46px}.gPlot:active{transform:none;background:linear-gradient(0deg,#f6df912e,#ffffed0f)}\n.gMap .ncValley,.gAnim .ncValley{overflow:hidden}\n.nPlot .lLeaf,.nPlot .lPetal,.nPlot .lTulip,.nPlot .lOpen,.nPlot .lHead,.nPlot .lRise,.gNewSprout,.lFx,.nWing,.nButterfly,.lBurst{transform-origin:0 0;transform-box:view-box}\n.nGhost{opacity:.33;filter:saturate(.6)}.nPlotWaiting .nGhost .lHead{opacity:.88}.nPlotWaiting .nGhost .lRise{opacity:.82}\n.gardenMain:not(.noEntry) .nPlot:not(.nPlotWaiting) .lRise,.gardenMain:not(.noEntry) .gNewSprout{animation:gStem .69s cubic-bezier(.16,.88,.36,1) var(--shift) both}\n.gardenMain:not(.noEntry) .lHead{animation:gPetal .59s ease-out calc(var(--shift) + .13s) both}\n.gardenMain:not(.noEntry) .lLeaf,.gardenMain:not(.noEntry) .lPetal,.gardenMain:not(.noEntry) .lOpen,.gSimulator.didBloom .nPlotWaiting .lPetal,.gSimulator.didBloom .nPlotWaiting .lOpen{animation:gPetal .58s cubic-bezier(.22,.91,.26,1.08) calc(var(--d) + var(--shift)) both}\n.gardenMain:not(.noEntry) .lTulip{transform-origin:0 24px;animation:gBud .62s cubic-bezier(.17,.95,.25,1.11) calc(var(--shift) + var(--d)) both}\n.gardenMain.noEntry .gHero *,.gardenMain.noEntry .gMeter i{animation:none}\n.nButterfly{animation:gFly 2.45s cubic-bezier(.25,.62,.44,1) both}.nWing{animation:gFlap .22s ease-in-out 11}.noEntry .nButterfly,.noEntry .nWing,.gSimulator .nButterfly,.gSimulator .nWing{animation:none}\n.lBurst{opacity:0}.lFx.gTouched,.didBloom .nPlotWaiting .lFx{animation:gWave .63s ease-in-out}.lFx.gTouched .lBurst,.didBloom .nPlotWaiting .lBurst{animation:gScatter .65s ease-out var(--d) both}\n.gSimulator.near .gNewSprout{filter:drop-shadow(0 0 7px #ffcf38)}\n@keyframes gStem{from{transform:scale(.75,.35);opacity:0}to{transform:none;opacity:1}}@keyframes gPetal{from{opacity:0;transform:rotate(-17deg) scale(.25,.15)}to{opacity:1;transform:none}}@keyframes gBud{from{transform:scale(.15,.43) rotate(13deg);opacity:0}to{transform:none;opacity:1}}\n@keyframes gWave{0%,100%{transform:none}29%{transform:rotate(6deg) scale(1.055)}68%{transform:rotate(-3deg)}}@keyframes gFlap{50%{transform:scaleX(.28)}}@keyframes gFly{0%{transform:translate(155px,76px) rotate(28deg);opacity:0}14%{opacity:1}37%{transform:translate(76px,2px) rotate(-23deg)}70%{transform:translate(29px,26px)}94%{transform:translate(2px,-4px)}}\n@keyframes gScatter{from{opacity:0;transform:scale(.4)}28%{opacity:1}to{opacity:0;transform:translate(var(--dx),var(--dy)) scale(1.45) rotate(-40deg)}}\n.medalPanel{display:grid;gap:12px}.gScene{display:grid;justify-items:center;grid-template-columns:1fr minmax(0,51%) 1fr;align-items:center;background:radial-gradient(ellipse at 50% 33%,#217d5c,#004735 54%,#003427 92%);color:white;border-radius:23px;margin:0;position:relative;overflow:hidden;isolation:isolate;touch-action:pan-y;padding:15px 0 18px;box-shadow:inset 0 0 0 1px #b28f4c}\n.gArc{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;border:1px solid #ffffff3d;color:#fff4ce;background:#0628143a}.gBig{aspect-ratio:1;width:100%;max-width:175px}.gBig .ncGem{filter:drop-shadow(0 8px 8px #082c1da6)}\n.gDesc{grid-column:1/-1;text-align:center;padding:6px 9px 0}.gDesc h2{color:white;font-size:23px;line-height:1.6}.gDesc span{font-size:12px;color:#ffdc91;font-weight:bold}.gDesc p{font-size:12px;color:#e5f4e9}\n.gDust{position:absolute;inset:0 0 25%;pointer-events:none;z-index:-1}.gDust i{position:absolute;display:block;border-radius:50%;width:2px;height:2px;background:#ffe69d;box-shadow:0 0 5px #ffdf97;animation:gSpark 1s ease var(--spark) backwards}\n.gDust i:nth-child(4n){width:11px;height:11px;clip-path:polygon(0 50%,41% 41%,50% 0,59% 41%,100% 50%,59% 59%,50% 100%,41% 59%)}\n@keyframes gSpark{0%{opacity:0;transform:translateY(14px) scale(.2)}65%{opacity:1;transform:translateY(-5px) scale(1.4)}}\n.gScenesHead{margin-bottom:-7px}.gReplay{display:flex;gap:6px;font-size:12px;align-items:center;min-height:42px;color:var(--green);font-weight:bold;padding-inline:5px}.gMoves{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:4px;border-radius:15px;background:#ebeee8}\n.gMoves button{border-radius:11px;min-height:44px;font-size:11.5px;line-height:1.4;font-weight:700;padding:4px;color:#465e51}.gMoves button[aria-pressed=true]{color:var(--green);background:#fff;box-shadow:0 2px 6px #11332312}.gSimulator{border-radius:22px;overflow:hidden;background:white;border:1px solid #dedfcc}\n.gPreviewTop{display:flex;gap:13px;align-items:center;padding:13px 15px;background:linear-gradient(115deg,#003d30,#06614a);color:white}.gPreviewTop h2{font-size:18px}.gPreviewTop span{color:#ffe8b6;font-size:12px}\n.gToken{width:86px;height:86px;flex-shrink:0}.gSimFoot{padding:12px 17px 0;font-weight:700;font-size:13px}.gSimFoot b{color:var(--green);font-size:18px}\n#gRange{display:block;padding:0;appearance:none;margin:0 18px;width:calc(100% - 36px);height:41px;border-radius:0;border:0;outline-offset:1px;cursor:grab;background:linear-gradient(to left,#14785f 0 var(--pos),#e4ece4 var(--pos)) center/100% 7px no-repeat}#gRange::-webkit-slider-thumb{appearance:none;display:block;background:radial-gradient(circle,#fff6da 18%,#107358 22%);border:3px solid white;box-shadow:0 1px 5px #082d212d,0 0 0 1px #00765755;width:25px;height:25px;border-radius:100%}\n.gEnds{padding:0 17px 12px;font-size:12px;color:#466058}.gSimHint{text-align:center;font-size:13px;color:#37594d;line-height:1.85}\n@media(min-width:380px){.gActions{grid-template-columns:1.13fr 1fr}.gActions .btn{font-size:13px;padding:9px 4px}}\n@media(max-width:365px){.gHero.scene{padding:12px}.gHero.scene .copy{min-height:103px}.gHero .kicker,.gHero .sub{font-size:11px}.gName{font-size:22px;gap:4px}.gMini{width:51px;height:51px}.gTitle{padding:7px 12px}.gTitle h3{font-size:16px}.gFoot{padding:10px 12px 0}.gPlot{font-size:13px}.gPlot>span{font-size:10px}.gNext{font-size:12px}.gPlot.p2 span{padding:1px 6px}.gPlot.p2 span svg{height:11px}.gMoves button{font-size:11px}.gPreviewTop h2{font-size:16px}}\n@media(prefers-reduced-motion:reduce){.gHero *,.ncValley *,.gScene *{animation:none!important}}\n.gSimulator.didBloom .nPlotWaiting .nGhost {filter:none}\n.gSimulator.didBloom .nPlotWaiting .nGhost :is(.lHead,.lRise){opacity:1}.gSimulator.didBloom .nPlotWaiting .nGhost .lHead{filter:drop-shadow(0 0 6px #ffc44d)}\n.gSimulator.didBloom .nPlotWaiting .nGhost .lPetal{--shift:0ms;animation-duration:.42s}.gSimulator.didBloom .nPlotWaiting .lOpen{--shift:0ms}\n.gSimulator.didBloom .nPlot2 .lFx>g:first-child{display:none}\n.gSimFoot label{padding:0}\n\n.gardenMain{display:block;width:100%;height:100%}.ncValley,.ncGem{display:block;width:100%;height:100%}.nGhost{opacity:.23}.still *{animation:none!important;transition:none!important}";
const panel=document.createElement("div");
box.replaceChildren(sheet,panel);
let last;
return function update(p){
 const active=Math.max(-1,Math.min(3,Math.floor(p.index)));
 const progress=Math.max(0,Math.min(1,p.progress));
 panel.className="gardenMain"+(p.reduce?" still garden-quiet noEntry":"");
 if(p.badge){panel.innerHTML=gardenMedal(active,p.variant);return}
 const sprig=panel.querySelector("[data-sprig]");
 if(last===active&&sprig){sprig.innerHTML=valley.sprout(progress);return}
 panel.innerHTML=valley.draw(active,progress);
 last=active;
}
}
