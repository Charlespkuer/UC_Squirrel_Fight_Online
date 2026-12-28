// Rebuild SVG outlines for the family UI from this checkout's original
// shape tags, HD lettering, and the supplementary drawings below.
'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const root=path.resolve(__dirname,'..'), hd=path.join(root,'reference/HD-version/松鼠大战HD版方案');
const glyphs={};
function bounds(points){
  const xs=points.map(p=>p[0]), ys=points.map(p=>p[1]);
  return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
}
// Keep the original sloped terminals and quadratic curves. Centre the actual
// ink, not the Flash text box. The word assembler uses 100-unit em squares.
function normalize(lines) {
  const [l,t,r,b]=bounds(lines.flatMap(d=>Array.from(d.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g),p=>[+p[1],+p[2]])));
  const k=100/Math.max(r-l,b-t);
  return lines.map(d=>d.replace(/(-?[\d.]+)[ ,](-?[\d.]+)/g,(_,x,y)=>
    Math.round((x-(l+r)/2)*k+50)+' '+Math.round((y-(b+t)/2)*k+50))).join('');
}
function take(bundle,id,index,letters){
  const shape=require(path.join(root,'images/ssfight/ui/tags-'+bundle+'.json')).find(t=>t.id===id);
  const loops=shape.pt[index].da.match(/M[^M]+/g);
  const boxes=loops.map(d=>bounds([...d.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map(m=>[+m[1],+m[2]])));
  const l=Math.min(...boxes.map(b=>b[0])),r=Math.max(...boxes.map(b=>b[2]));
  [...letters].forEach((ch,i)=>{
    if(ch==='-')return;
    glyphs[ch]=normalize(loops.filter((_,j)=>Math.floor(((boxes[j][0]+boxes[j][2])/2-l)*letters.length/(r-l))===i));
  });
}
take('challenge',4398,2,'-定');
take('challenge',4722,7,'返回');
take('challenge',4718,5,'退---');
take('challenge',4718,13,'查-');
take('challenge',7594,0,'排行-');
take('challenge',7576,0,'-入');
take('status',7213,1,'转-');
take('compose',4400,0,'出-');
take('daoju',4877,0,'-成');
take('campaign',3193,1,'-名');
take('home',7135,1,'-家');
take('challenge',4418,2,'取消');
take('fight',3468,0,'我的--');
take('homeland',3894,1,'大-');
take('homeland',3891,0,'刷新');
take('homeland',3827,1,'领-');
take('notice',4403,6,'公告-');
take('status',4576,0,'-下');
take('status',4690,1,'-动');
take('status',3660,2,'---果');
take('summons',4334,1,'确认');
take('classic-additions',3765,1,'请--');

// RGBA8 PNG reader for the source sheets. Only the letter face is sampled;
// baked backgrounds, black strokes, shadows and bevels are not in the output.
function sheet(file){
  const png=fs.readFileSync(file),w=png.readUInt32BE(16),h=png.readUInt32BE(20);
  if(png[24]!==8||png[25]!==6||png[28]) throw Error('Expected RGBA8 '+file);
  const chunks=[];
  for(let p=8;p<png.length;){
    const n=png.readUInt32BE(p);
    if(png.toString('ascii',p+4,p+8)==='IDAT')chunks.push(png.subarray(p+8,p+8+n));
    p+=12+n;
  }
  const rows=zlib.inflateSync(Buffer.concat(chunks)), stride=4*w, bytes=Buffer.alloc(stride*h);
  function predict(a,b,c){
    const pa=Math.abs(b-c),pb=Math.abs(a-c),pc=Math.abs(a+b-2*c);
    return pa<=pb&&pa<=pc?a:pb<=pc?b:c;
  }
  for(let y=0,k=0,i=0;y<h;y++){
    const type=rows[k++];
    for(let x=0;x<stride;x++,i++){
      const a=x>=4?bytes[i-4]:0,b=bytes[i-stride]||0,c=x>=4?bytes[i-stride-4]||0:0;
      bytes[i]=rows[k++]+(type===0?0:type===1?a:type===2?b:type===3?(a+b)>>1:predict(a,b,c));
    }
  }
  return {w,h,ink(x,y){
    if(x<0||x>=w||y<0||y>=h)return 0;
    const i=4*(y*w+x);
    return (bytes[i]*.48+bytes[i+1]*.52)*bytes[i+3]/255;
  }};
}
const sheets=new Map();
function source(n,key){
  const file=key===undefined?path.join(hd,'其他HD版资源/images/resource_'+n+'.png'):
    path.join(hd,'02_家族系统/images/ui/slices/resource_'+n,key+'.png');
  if(!sheets.has(file))sheets.set(file,sheet(file));
  return sheets.get(file);
}

// Subpixel iso-contours. Interpolate on the antialiased face instead of
// emitting runs of pixels, keep narrow counters, discard isolated specks.
function trace(src,x0,x1,y0=0,y1=src.h,threshold=144){
  const field=(x,y)=>x<x0||x>=x1||y<y0||y>=y1?0:src.ink(x,y);
  const neighbors=new Map(), points=new Map();
  function link(a,b){
    if(!neighbors.has(a))neighbors.set(a,[]);
    neighbors.get(a).push(b);
  }
  for(let y=y0-1;y<y1;y++)for(let x=x0-1;x<x1;x++){
    const val=[field(x,y),field(x+1,y),field(x+1,y+1),field(x,y+1)];
    const pos=[[x,y],[x+1,y],[x+1,y+1],[x,y+1]], crossings=[];
    const ids=[2*(x+y*2048),2*(x+y*2048)+3,2*(x+(y+1)*2048),2*(x+y*2048)+1];
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      if((val[i]>=threshold)===(val[j]>=threshold))continue;
      const u=(threshold-val[i])/(val[j]-val[i]);
      points.set(ids[i],pos[i].map((v,k)=>v+(pos[j][k]-v)*u));
      crossings.push(ids[i]);
    }
    if(crossings.length===4&&(val[0]>=threshold)!==(val.reduce((a,b)=>a+b)/4>=threshold))
      crossings.push(crossings.shift());
    for(let i=0;i<crossings.length;i+=2){
      link(crossings[i],crossings[i+1]);link(crossings[i+1],crossings[i]);
    }
  }
  const paths=[];
  for(const start of neighbors.keys()){
    let a=start,prev;
    const ring=[];
    do{
      ring.push(points.get(a));
      const next=neighbors.get(a).find(v=>v!==prev);
      neighbors.delete(a);
      prev=a;a=next;
    }while(a!==start);
    if(ring.length<6)continue;
    const [l,t,r,b]=bounds(ring);
    if((r-l)*(b-t)<1.5)continue;
    const dist=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
    const far=p=>ring.reduce((i,q,j)=>dist(p,q)>dist(p,ring[i])?j:i,0);
    const i=far(ring[0]),j=far(ring[i]),n=ring.length;
    const arc=(a,b)=>Array.from({length:(b-a+n)%n+1},(_,k)=>ring[(k+a)%n]);
    // Approximate straight cuts with a single edge; use smooth quadratics
    // for bowl shoulders, hooks and other genuinely curved sections.
    function fit(p){
      const a=p[0],b=p.at(-1),dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1;
      let error=0,split=0;
      for(let i=1;i<p.length-1;i++){
        const d=Math.abs((p[i][1]-a[1])*dx-(p[i][0]-a[0])*dy)/len;
        if(d>error){error=d;split=i;}
      }
      if(error<.47) return 'L'+b;
      if(p.length>=5 && len>3 && error<len*.55){
        let sx=0,sy=0,weight=0;
        const ts=[0];
        for(let i=1;i<p.length;i++)ts.push(ts.at(-1)+dist(p[i-1],p[i]));
        const ab=(i,k)=>{const u=ts[i]/ts.at(-1);return p[i][k]-(1-u)**2*a[k]-u*u*b[k];};
        const c=i=>{const u=ts[i]/ts.at(-1);return 2*u*(1-u);};
        for(let i=1;i<p.length-1;i++){
          sx+=ab(i,0)*c(i);sy+=ab(i,1)*c(i);weight+=c(i)**2;
        }
        const q=[sx/weight,sy/weight];
        if(p.every((_,i)=>Math.hypot(ab(i,0)-c(i)*q[0],ab(i,1)-c(i)*q[1])<.48))
          return 'Q'+q+' '+b;
      }
      return fit(p.slice(0,split+1))+fit(p.slice(split));
    }
    paths.push('M'+ring[i]+fit(arc(i,j))+fit(arc(j,i)));
  }
  if(!paths.length)throw Error('Empty crop '+x0);
  return normalize(paths);
}
function hdWord(n,key,letters,cuts,threshold){
  const src=source(n,key);
  for(const [i,ch] of [...letters].entries())if(ch!=='-')
    glyphs[ch]=trace(src,cuts[i],cuts[i+1]||src.w,0,src.h,threshold);
}
// The large titles have cleaner counters than the small navigation replicas.
hdWord(22,54,'-族聊天',[0,48,96,145]);
hdWord(22,58,'创建',[0,47,96],180);
hdWord(22,6,'已申-',[0,39,82]);
hdWord(22,20,'任务',[0,37],124);
hdWord(22,21,'-员',[0,38],124);
hdWord(22,22,'福利',[0,38],124);
hdWord(22,62,'修改',[0,41]);
hdWord(22,28,'-长',[0,31,59]);
hdWord(22,1,'--结-',[60,98,137,179]);
hdWord(9,21,'-找',[0,35]);
hdWord(2,34,'兑换',[0,41]);
hdWord(10,17,'--管理',[0,40,79,120],183);
hdWord(10,14,'-上',[0,36]);
hdWord(15,20,'发送',[0,37,71]);
hdWord(1,47,'-命',[0,28]);

const sheet19=source(19);
glyphs.村=trace(sheet19,253,308,770,829);
glyphs.庄=trace(sheet19,308,363,770,829);
glyphs.称=trace(source(16),965,1002,380,427);

// GuildWar, GuildBoss, Escort and FamilyFare display lettering.
hdWord(22,80,'战报',[0,44]);
hdWord(22,77,'镖-天-',[0,49,97,145]);
hdWord(22,79,'-起劫-',[0,43,84,126]);
hdWord(22,'79a','--押-',[0,43,84,126]);
hdWord(22,67,'BOS--侵',[0,24,48,70,94,125]);
// Keep the two counters open when the title is scaled to 12 stage units.
glyphs.B='M8 8Q77 0 86 14Q99 31 79 46Q102 54 94 78Q86 103 9 97Z M35 26L35 41Q65 42 63 31Q63 22 35 26Z M36 59L36 77Q68 78 68 67Q68 56 36 59Z';
hdWord(22,71,'切磋',[12,39,67],228);
hdWord(17,14,'规则',[0,38]);
hdWord(17,30,'投票记录',[0,37,73,110]);
hdWord(17,32,'-奖',[0,38]);
hdWord(17,20,'历史',[0,36,72],120);
hdWord(17,34,'参-',[0,36]);
hdWord(2,33,'详情',[0,36]);
hdWord(1,36,'加-好友',[0,30,60,90]);
hdWord(4,31,'-斗',[0,39]);
glyphs.群='M0 23L21 21L22 16L5 18L4 6L43 2L44 18L49 18L49 32L44 32L45 48L21 51L18 57Q37 52 47 57L46 95L13 99L10 79L4 82L0 67L11 51L4 52L3 40L16 39L18 34L0 35Z M32 15L31 21L36 21L36 14Z M29 34L28 39L36 39L36 33Z M23 70L24 84L34 83L34 69Z M52 19L58 18L51 6L66 1L74 15L80 0L94 4L87 16L98 15L99 31L82 32L82 39L96 38L97 53L82 54L82 61L100 60L99 76L82 77L81 99L64 98L65 78L50 79L49 64L65 62L65 55L52 57L51 42L65 41L65 34L52 35Z';
glyphs.英='M4 14L22 11L20 3L39 2L40 10L61 9L62 1L81 3L80 9L97 9L96 24L79 25L77 33L60 31L60 25L42 26L43 34L25 36L24 28L6 30Z M3 63L12 62L11 39L41 36L41 29L60 29L59 36Q82 31 88 40L87 58L98 58L99 72L66 73Q74 81 99 85L91 100Q61 95 51 80Q41 92 9 100L2 85Q20 83 32 75L3 78Z M29 52L29 61L40 60L41 50Z M59 49L58 59L71 58Q76 45 59 49Z';
glyphs.会='M0 32Q26 20 40 1L58 3Q67 17 100 28L91 45L80 40L79 50L21 53L20 43L10 48Z M32 35L69 34L49 20Z M6 60L94 55L95 70L53 73L43 84L65 82L62 77L78 72L96 94L78 100L74 94L14 99L12 86L29 74L6 76Z';
glyphs.快='M2 55L5 24L17 26L15 58Z M18 4L35 2L36 22L43 18L46 31L43 43L37 39L36 97L18 100Z M43 48L58 47L59 35L47 36L46 20L59 18L59 1L76 3L75 17L93 16L94 45L100 45L100 61L80 62Q84 74 100 85L89 99L68 77L48 100L36 87Q54 73 55 63L42 65Z M74 32L74 46L81 46L80 32Z';
glyphs.进='M7 11L21 2L35 21L19 30Z M2 38L32 34L34 73Q51 85 99 77L97 96Q47 103 25 88L10 98L1 84L15 72L14 53L4 55Z M38 18L48 16L48 4L65 3L65 15L73 14L73 0L90 2L89 13L97 13L98 28L89 29L89 39L99 38L100 54L89 54L88 76L71 75L72 56L62 56L52 76L36 68L43 58L36 58L35 43L47 42L48 32L38 33Z M65 31L64 41L73 40L73 30Z';

// Additional characters not found as clean faces in the HD sheets.
// Each contour describes the filled silhouette incl. flared ends and
// negative spaces. No centre-line stroking or per-position rotation.
Object.assign(glyphs,{
  // Keep the top bar and inner 口 separate from 冂 at approval-button size.
  同:'M1 7L17 4L19 7Q48 0 77 2Q98 3 98 23L96 98L73 100L70 85L79 83L80 25Q80 18 72 18Q46 17 20 22L22 95L4 98Z M27 31Q48 26 74 27L73 41L28 44Z M29 52Q48 47 69 49Q75 50 74 59L72 84L30 87Z M43 63L44 74L59 73L60 62Z',
  解:'M0 33Q5 13 14 2Q22 1 27 8Q42 9 46 18Q49 24 42 35Q49 37 50 48L47 94L43 99L29 95L32 81L17 82L17 95L4 97Q0 76 3 39Z M16 31L29 30L31 23Q23 16 16 31Z M15 43L14 51L21 52L22 42Z M30 43L29 52L36 53L37 45Z M15 62L15 72L22 71L21 62Z M30 63L30 72L36 72L37 63Z M51 10Q69 1 86 7Q104 13 94 41L79 38Q86 19 76 19L67 42L53 36L59 22L50 24Z M56 40L68 45L66 51L70 51L73 41L88 44L86 51L97 50L98 63L85 65L85 70L100 68L99 83L84 85L82 100L65 98L68 86L52 89L50 74L69 72L70 65L62 65L60 70L48 66Z',
  散:'M0 34L8 32L7 26L2 26L0 13L6 11L4 5L19 1L22 10L31 9L33 0L47 3L46 10L53 10L50 23L44 23L43 30L51 31L49 44Q28 43 2 50Z M22 32L30 31L31 23L22 24Z M5 54Q25 44 41 48Q57 51 45 99L29 94L32 86L22 87L24 97L9 100Z M20 63Q28 60 35 62Q36 55 19 58Z M21 79L35 77L35 71L20 73Z M67 1L83 7L77 19L100 17L98 34L93 34Q90 60 81 71L100 84L91 99Q80 94 70 84L57 99L48 88L61 72Q53 60 53 47L66 42L72 58L77 35L69 36L62 45L49 37Q60 22 67 1Z',
  殿:'M0 90Q8 59 6 10Q29 2 49 6Q57 15 50 34L22 35L21 42L26 41L26 37L35 36L35 41L41 41L42 36L51 37L49 54L45 54L45 60L52 60L50 73L18 76L14 96Z M21 24L37 23Q39 15 21 18Z M29 62L37 60L37 53L29 54Z M16 92L26 76L38 81L29 100Z M36 79L46 74L54 87L44 95Z M52 33Q60 20 58 5Q74 0 90 3L87 24L98 22L99 37Q64 46 74 16L69 17Q68 31 63 40Z M53 44Q77 37 96 44Q95 63 85 76L100 86L93 100L73 87L58 99L49 87L63 77L54 63L66 57L74 66L79 55L55 58Z',
  态:'M0 20L40 16L41 2L61 3L60 14L96 11L98 28L68 29Q77 39 100 45L93 61Q67 55 52 36Q40 54 10 66L1 52Q26 42 32 33L4 37Z M41 50L53 42L64 56L51 64Z M2 90L10 67L25 70L20 95Z M30 65L46 66Q43 87 66 77L65 69L80 68L85 91Q54 103 35 95Q27 87 30 65Z M49 67L62 62L67 74L55 78Z M79 64L92 58L100 81L87 85Z',
  页:'M1 9Q41 1 97 4L98 20L61 20L57 26Q77 23 89 29Q98 40 89 74L72 69Q78 42 68 41Q55 38 28 44L30 70L12 72L8 30L36 28L40 21L4 26Z M42 48L62 47Q64 85 15 100L7 84Q42 72 42 48Z M66 68Q87 74 98 85L87 99L57 82Z',
  未:'M9 17L38 14L37 2L59 0L60 13L88 10L90 28L60 30L61 37L97 35L99 54L69 53Q79 64 100 74L89 91Q71 82 61 68L62 98L41 100L41 70Q29 85 12 95L0 79L30 55L5 59L2 41L40 38L39 31L13 34Z',
  本:'M1 24Q14 20 39 19L39 2L60 1L60 18L97 14L99 33L70 34Q80 50 100 63L89 80L76 69L76 83L60 84L59 100L40 99L40 85L25 86L24 73L12 84L0 69Q18 54 28 37L5 42Z M28 68L41 67L42 49Z M60 49L60 66L74 66Z',
  地:'M1 28L12 26L10 8L28 6L29 23L38 22L38 38L30 40L32 68L38 66L39 83L6 94L1 75L15 72L13 43L2 45Z M39 40L42 39L42 17L58 15L58 32L63 30L64 0L79 2L78 25L93 19Q101 36 94 63L80 60L82 42L78 44L76 72L62 70L63 49L58 51L58 79Q69 82 84 77L83 68L97 67L100 91Q74 103 45 96Q40 84 42 57L36 59L34 43Z',
  预:'M4 8Q23 2 48 6L46 18L34 32L35 35L46 34L43 60L32 59L33 48L29 48L31 98L13 99L12 85L17 84L16 50L2 52L1 38L16 36L8 28L18 20L23 25L29 18L5 22Z M50 6L96 1L99 16L80 18L77 25L94 25L96 70L82 69L81 39L64 41L65 72L51 73L48 29L62 27L65 19L51 21Z M68 44L79 44Q83 80 46 100L36 87Q69 73 68 44Z M83 72L100 87L90 99L74 82Z',
  览:'M9 8L26 6L27 35L9 37Z M30 2L47 4L44 36L30 35Z M61 1L77 5L75 10L98 8L99 23L68 24L60 36L46 28Z M68 30L81 23L91 34L77 41Z M10 43Q49 35 88 41Q93 50 88 75L71 72L72 55Q53 52 29 56L30 72L13 74Z M39 59L54 60Q54 92 7 100L1 84Q38 78 39 59Z M56 61L70 60L69 81L82 80L82 74L96 73L100 93Q71 102 55 96Z',
  重:'M11 6L85 0L89 12L58 15L58 19L98 16L100 29L58 31L58 35L86 34Q91 48 87 67L58 68L58 72L89 70L90 81L58 82L58 86L99 84L99 97L3 100L1 88L42 87L42 83L11 85L10 74L42 73L42 69L13 71L10 38L42 36L42 32L1 35L0 22L42 20L42 16L14 18Z M27 45L28 50L42 49L42 44Z M58 43L58 48L72 48L71 43Z M28 58L28 63L42 62L42 57Z M58 56L58 61L72 60L72 55Z',
  置:'M7 4Q48 0 93 3L92 26L59 27L59 31L99 29L99 40L58 42L57 46Q77 44 86 46L87 85L99 84L100 97L2 100L1 87L13 86L11 48L40 46L41 43L2 45L1 33L42 32L42 28L9 30Z M24 13L24 20L32 19L32 12Z M46 12L46 19L55 18L55 12Z M68 11L68 18L77 18L77 11Z M28 56L28 60L70 59L70 54Z M29 69L70 68L70 64L29 65Z M29 79L29 85L71 84L71 78Z',
  拒:'M0 23L11 21L9 4L27 1L29 18L37 18L37 35L29 36L30 47L37 44L40 60L30 65L31 96L10 100L6 84L14 82L14 72L5 76L0 58L13 54L12 39L2 41Z M39 9L95 4L97 21L57 24L57 32Q73 30 92 32L94 67L58 69L58 79L98 76L100 94L42 98Z M57 47L57 54L77 53L76 46Z',
  绝:'M21 0L37 6L19 33L26 32L34 21L45 30L23 59L35 55L39 68L7 77L2 64L16 46L5 49L1 36Z M2 84L38 73L43 88L6 99Z M41 28Q53 17 60 1L75 4L73 9L92 10L93 19L85 31L95 31L97 65L60 67L60 81Q71 83 84 79L84 71L97 70L100 93Q64 103 46 96L44 40L40 36Z M58 32L68 31L74 22L66 22Z M58 45L58 54L65 54L65 44Z M78 44L78 53L84 53L84 44Z',
  保:'M0 43Q16 24 22 1L40 6L30 29L32 98L13 100L13 55L9 60Z M37 9Q65 2 94 5L92 41L75 42L75 47L99 45L99 61L81 62L100 79L90 93L74 77L74 98L57 99L58 76L42 94L32 82L49 64L36 66L34 50L58 48L58 43L40 45Z M55 22L55 30L76 28L77 20Z',
  存:'M0 19L33 16L38 0L59 3L55 14L97 10L100 27L47 31L34 49L35 98L16 100L16 65L9 70L0 55L23 33L3 36Z M45 38Q66 32 91 34L93 47L79 57L79 60L99 59L99 75L79 75L78 99L51 97L52 82L61 83L61 76L38 78L37 63L61 61L61 54L69 48L46 52Z',
  移:'M2 10L43 1L47 16L32 20L32 28L44 27L45 41L33 43L47 57L38 69L32 62L33 98L17 100L16 68L8 81L0 64L14 45L2 47L0 31L16 30L16 24L6 26Z M44 25L64 0L78 4L75 9L94 8L96 20Q82 47 48 55L42 42L58 36L53 30L50 33Z M63 24L71 29L77 21L67 21Z M46 65L74 43L87 47L84 52L98 52L100 65Q86 94 44 100L39 86L59 81L54 74L51 76Z M65 68L73 74L81 64L70 64Z',
  让:'M10 10L23 1L39 18L25 29Z M1 35L32 30L34 68L42 62L48 77L18 98L14 50L3 52Z M48 78L58 77L55 5L76 3L76 34L95 31L98 50L77 52L77 75L99 74L100 93L49 96L42 86Z',
  副:'M1 7L55 2L57 16L2 20Z M6 24L53 20L54 45L9 48Z M22 31L22 37L39 36L39 30Z M3 53L56 49L56 95L6 99Z M17 64L18 70L24 69L24 63Z M35 62L35 69L42 68L42 62Z M18 80L18 87L25 86L25 79Z M36 79L36 85L43 85L43 78Z M60 21L75 19L74 72L59 71Z M82 1L99 4L96 99L67 97L68 80L80 81Z',
  护:'M0 23L11 21L9 4L27 1L29 18L39 18L38 35L29 36L30 47L38 44L41 60L30 65L31 96L10 100L6 84L14 82L14 72L5 76L0 58L13 54L12 39L2 41Z M33 90Q48 65 42 25L61 23L52 9L69 1L81 18L74 21Q81 16 94 23Q101 33 97 63L61 66Q59 84 49 100Z M61 40L62 50L81 49L80 37Z',
  法:'M7 12L19 0L37 13L26 27Z M1 42L10 29L31 39L23 55Z M2 86L20 58L34 69L17 99Z M37 21L57 19L56 3L76 1L76 17L94 16L96 32L77 33L77 41L98 40L100 57L69 58L55 80L78 76L73 67L87 61L100 93L84 100L82 92L37 99L32 83L49 59L34 61L32 44L58 43L58 35L38 37Z',
  撤:'M1 23L8 22L8 3L22 1L23 20L29 19L29 33L23 35L23 46L28 44L30 59L23 62L24 96L6 100L3 84L10 83L10 68L3 71L0 55L10 51L9 38L2 39Z M28 11L39 10L36 3L50 0L54 9L64 9L65 21L50 22L45 30L54 29L53 26L62 23L67 40L56 43L55 40L31 43L29 33L36 23L30 24Z M31 47L62 44L64 96L49 99L47 87L52 87L52 82L43 83L43 98L31 98Z M42 56L42 61L52 60L52 55Z M42 70L42 75L52 74L52 69Z M75 1L89 4L85 20L99 18L100 33L95 34Q95 59 89 73L100 88L91 100L80 86L70 99L63 85L72 73L65 46L76 42L81 57L82 34L79 34L76 41L64 34Z',
  意:'M11 10L39 9L36 3L57 0L61 8L88 7L90 19L76 20L72 27L98 25L100 37L1 41L0 29L26 28L22 21L12 22Z M41 21L43 28L54 27L58 20Z M14 45L84 42L86 73L16 76Z M31 53L31 58L69 56L69 51Z M32 65L32 69L70 67L70 63Z M2 93L12 77L25 82L17 100Z M29 79L44 77L46 88L66 86L66 79L78 79L80 96Q53 102 30 98Z M48 78L60 75L65 83L53 86Z M79 78L90 73L100 90L88 97Z'
});

// At 10–14 stage units the atlas loses some enclosed spaces. Retain the
// reference outline but open the eyelets a little for the in-game sizes.
function counters(ch,count,paths){
  glyphs[ch]=glyphs[ch].match(/M[^M]*/g).slice(0,count).join('')+paths;
}
counters('理',1,'M54 17L54 27L63 26L63 16Z M75 16L75 26L86 26Q86 15 75 16Z M53 37Q54 48 64 48L63 37Z M76 37L76 48Q86 47 86 36Z');
counters('聊',1,'M18 16L18 26L26 26L27 17Z M36 73Q42 50 44 15Q39 17 36 23L32 70Z M52 74L58 38L67 37L65 16L55 21L49 66Z M83 62Q92 35 80 28Z M16 39L16 49L24 48L25 39Z M15 61L15 72L23 70L23 61Z');
// Match the open space between the roof and the horizontal on 回家.
glyphs.家=glyphs.家.replace('L37 28L80 30','L30 28L80 32');
counters('族',1,'M55 33L60 33L64 25L59 25Z');
counters('转',1,'M3 18L15 16L18 2L34 5L30 15L40 15L38 30L25 31L19 43L22 43L24 35L36 36L35 42L39 42L40 54L34 55L34 61L41 59L43 74L34 76L36 97L17 99L17 80L3 84L0 68L17 65L18 57L4 59L2 48L10 33L3 34Z');
counters('退',1,'M76 28Q78 10 49 17L48 21L69 22L68 31L46 29L46 36Q78 41 76 28Z M67 58L73 65L79 57Z M24 33Q14 29 4 27L9 11L28 17Z M55 73Q45 64 55 52L44 50Q39 72 55 73Z');
counters('福',1,'M50 31Q62 40 80 28Q58 21 50 31Z M33 64L44 46L58 44Q45 44 38 36L25 55Z M51 56L50 66L59 66L60 56Z M71 56L70 65L82 64Q80 56 71 56Z M50 73Q51 83 59 82L59 73Z M70 73L69 82Q80 81 81 72Z');
counters('建',1,'M81 22Q80 12 66 14L66 22Z M35 78L54 76L54 70L38 71L37 61L53 60L53 55L40 56L38 48L53 46L53 41L35 41L34 35L53 34L53 30L29 31L23 51Q39 59 30 76Z M67 31L67 39Q78 40 81 31Z M67 75L68 83L85 84L88 78Z');
counters('管',3,'M23 49L47 43L32 41L19 43L15 54L20 56Z M34 60L62 59Q66 50 35 53Z M35 72L61 69L37 66Z M34 87L72 86Q72 76 34 80Z');
for(const ch of Object.keys(glyphs)){
  glyphs[ch]=glyphs[ch].match(/M[^M]+/g).map(d=>d.trim().replace(/Z$/,'')+'Z').join('');
}

// Generate a compact, dependency-free runtime. Store a single copy of each
// face. Both tools/build-family.cjs and the in-game pages consume it.
function familyType(root,solid){
  const ns='http://www.w3.org/2000/svg';
  const cache=new Map();
  function layout(value){
    if(cache.has(value))return cache.get(value);
    const chars=Array.from(value);
    if(!chars.length||chars.some(c=>!solid[c])) return null;
    const spacing=110;
    const d=chars.map((c,i)=>solid[c].replace(/(\d+) (\d+)/g,(_,x,y)=>(+x+i*spacing)+' '+y)).join('');
    const word={d,w:(chars.length-1)*spacing+100};
    cache.set(value,word);
    return word;
  }
  function draw(host,value,x,y,size,width,border='#701e0a',fill='white'){
    const word=layout(value);
    if(!word)return false;
    const group=document.createElementNS(ns,'g');
    group.setAttribute('aria-label',value);
    group.setAttribute('pointer-events','none');
    const sx=Math.min(size/100,width/word.w);
    const sy=Math.min(size/100,sx*1.09);
    group.setAttribute('transform','translate('+x+' '+y+') scale('+sx+' '+sy+') translate('+(-word.w/2)+' -50)');
    const face=document.createElementNS(ns,'path');
    face.setAttribute('d',word.d);
    face.setAttribute('fill-rule','evenodd');
    face.setAttribute('fill',fill);
    if(border){
      face.setAttribute('paint-order','stroke fill');
      face.setAttribute('stroke-linejoin','round');
      face.setAttribute('stroke',border);
      face.setAttribute('stroke-width','17');
    }
    group.appendChild(face);
    host.appendChild(group);
    return true;
  }
  root.SfFamilyType={solid,draw};
}
const out='// Generated by node tools/build-family-type.cjs — edit the sources there.\n('+
  familyType.toString()+")(typeof window==='undefined'?module.exports:window,"+JSON.stringify(glyphs,null,2)+');\n';
fs.writeFileSync(path.join(root,'js/ssfight/family-type.js'),out);
