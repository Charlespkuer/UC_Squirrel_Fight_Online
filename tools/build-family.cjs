// Run node tools/build-family.cjs to rebuild the classic village clips.
'use strict';
const fs=require('node:fs'), path=require('node:path');
const dir=path.join(__dirname,'../images/ssfight/ui');
const lib=name=>new Map(JSON.parse(fs.readFileSync(path.join(dir,'tags-'+name+'.json'))).map(t=>[t.id,t]));
const home=lib('home'), ranch=lib('summons');
const tags=[];
function clone(lib,source,id,trim=0){
  const shape={...lib.get(source),id};
  if(trim)shape.pt=shape.pt.slice(0,-trim);
  tags.push(shape);
}
function shape(id,draw){
  const pt=[],Fs=[];
  draw((color,da)=>{let fi=Fs.findIndex(f=>f.c==='#'+color);if(fi<0)fi=Fs.push({tp:1,c:'#'+color})-1;pt.push({da,fi});});
  tags.push({id,tp:2,pt,Fs});
}
const place=(id,d,x=0,y=0,k=1,na='',ky=k)=>({tp:26,rp:true,id:String(id),d,ma:[k,0,0,ky,x,y].join(','),...(na?{na}:{})});
function clip(id,...frames){tags.push({id,tp:39,Sf:frames.flatMap(frame=>[...frame,{tp:1}])});}
const {solid}=require('../js/ssfight/family-type.js').SfFamilyType;
// The source paths use absolute M/L/Q/H/V coordinates.
function letter(c,x,y,k) {
  return solid[c].replace(/([A-Z])([^A-Z]*)/g,(_,cmd,nums)=>cmd+nums.trim().split(/ +/).filter(Boolean)
    .map((n,i)=>+(n*k+(cmd==='V'||i%2?y:x)).toFixed(2)).join(' '));
}
function word(x,y,k){return letter('家',x,y,k)+letter('族',x+108*k,y,k);}
const rect=(x,y,w,h,r)=>'M'+(x+r)+' '+y+'h'+(w-2*r)+'q'+r+' 0 '+r+' '+r+'v'+(h-2*r)+'q0 '+r+' '+(-r)+' '+r+'h'+(2*r-w)+'q'+(-r)+' 0 '+(-r)+' '+(-r)+'v'+(2*r-h)+'q0 '+(-r)+' '+r+' '+(-r)+'Z';
const oval=(x,y,a,b=a)=>'M'+(x-a)+' '+y+'a'+a+' '+b+' 0 1 0 '+(2*a)+' 0a'+a+' '+b+' 0 1 0 '+(-2*a)+' 0';
// HD stage_05 coordinates. Reuse the carved halves across all five frames.
// Negative X scale mirrors the side pieces only, leaving the roof and tablet asymmetric.
const ink='431e12';
function hallShape(id,paint){
  const pt=[],Fs=[],palette=new Map();
  function fill(key){
    if(palette.has(key))return palette.get(key);
    const [kind,...colors]=key.split('/');
    const f=colors.length?{tp:kind==='r'?3:2,
      ...(kind==='r'?{cx:'.43',cy:'.41',r:'.64'}:kind==='v'?{x1:0,y1:0,x2:0,y2:1}:{x1:0,y1:0,x2:1,y2:0}),
      sp:colors.map((c,i)=>({offset:i/(colors.length-1),'stop-color':'#'+c}))}:{tp:1,c:'#'+key};
    palette.set(key,Fs.length);return Fs.push(f)-1;
  }
  paint((key,da)=>pt.push({da,fi:fill(key)}));
  tags.push({id,tp:2,pt,Fs});
}
const ivory='h/8e5239/eed2b0/fff6da/deac8d/97593c';
const wood='h/542716/b36739/d28b4d/7e3f21/472013';
const ember='r/ff882e/f25216/d43712/7e2011';
function horn(p,x,y,k,lean){
  const path=d=>d.replace(/([MLQ])([^MLQZ]*)/g,(_,c,n)=>c+n.trim().split(/ +/).map((v,i,a)=>+(i%2?y+v*k:x+(+v+lean*a[i+1])*k).toFixed(1)).join(' '));
  p(ink,path('M-12 0Q-15 -14 3 -32Q3 -16 11 -5Q11 4 -1 5Q-9 5 -12 0Z'));
  p(ivory,path('M-10 -1Q-12 -14 1 -27Q0 -16 9 -4Q6 3 -4 2Z'));
  p('fff8e5',path('M-6 -6Q-6 -16 0 -23L-2 -9Z'));
}
// The village bitmap includes a supply crate at (160,114). Keep the lawn
// and contact shadow outside the clickable building and its hover transform.
hallShape(94026,p=>{
  p('v/145f2a/14612b/16602c','M158 113Q168 111 184 114L184 129L159 130Z');
  p('124624',oval(160,153.5,32,7.1));
  p('103a20',oval(160,154,27,6));
});
clip(94027,[place(94026,1)]);
// Back posts and ridge beam, visible from tier two.
hallShape(94004,p=>{
  p(ink,'M57 87L74 71L96 69L101 76L164 75V98L104 103L104 146L89 152L84 107Q60 104 57 87');
  p(wood,'M85 92L103 88L101 140L92 142Z');
  p('v/e0ae66/9c562b/4f2419','M91 78H165V96H95Z');
  p('f4bc71','M101 80L164 78V82L101 85Z');
  p(ink,'M113 78L120 95L108 109L100 83ZM142 78L145 94L139 92Z');
  p(wood,oval(88,93,12,13));
  p(ink,'M61 70Q68 82 86 85Q78 91 84 109Q59 105 61 70Z');
  p('v/fff7dc/ffedce/d4997b/96604d','M63 76Q72 86 82 87Q77 95 81 106Q65 101 63 76');
  p('fff9ed','M65 80Q70 87 80 88L78 92Q67 88 65 80');
});
// Crooked shingle roof. Follow the stepped seams, not a rectangular tile grid.
hallShape(94005,p=>{
  p(ink,'M81 100Q101 69 102 34Q162 37 198 28Q215 17 232 18Q231 61 253 95Q176 97 84 104Z');
  p('v/f95c16/e94212/c03912/87200e','M86 98Q103 69 105 37Q171 37 199 30Q212 22 229 21Q229 59 248 92Z');
  p('ff8026','M106 39Q160 41 198 32L229 23L228 27L200 36Q145 47 106 42Z');
  p('812410','M104 52L119 54L141 46L144 36L147 47L170 53L193 46L200 35L198 29L204 39L214 43L231 38L232 42L214 47L215 64L231 69L239 67L242 74L229 74L212 69L192 77L194 90L189 91L185 78L169 75L150 81L154 97L147 96L145 80L132 75L116 78L100 69L101 65L116 72L124 58L110 59L103 56ZM128 57L120 73L133 70L144 76L146 52L143 51ZM149 52L148 75L168 70L173 57ZM176 56L173 71L190 72L210 65L211 47L201 41L194 51Z');
  p('fa5b1f','M128 58L144 53L141 65L132 70L124 68ZM151 54L165 58L157 61L150 68ZM178 58L193 53L188 61L176 65ZM197 53L202 45L209 49L201 58ZM218 49L231 45L230 53L220 54Z');
  p('e94617','M104 55L116 55L108 58L102 57ZM127 58L142 54L135 65L124 69ZM153 55L167 58L159 67L149 68ZM178 58L187 57L179 64ZM201 51L208 47L209 59L197 64ZM215 49L229 46L231 55L218 58ZM103 74L115 79L108 85L99 87ZM121 79L132 76L142 81L137 85L127 86ZM151 84L167 77L182 79L177 85L163 86ZM198 78L210 72L223 75L218 82L204 84Z');
  p('ff7023','M108 41L139 39L137 42L109 46ZM150 38L192 34L182 38L151 42ZM206 31L225 25L216 31L207 34Z');
  p('591e11','M85 96L99 92L113 94L127 89L146 93L173 88L190 91L216 86L237 90L248 88L252 96L86 102Z');
  p('ea9c48','M89 98L108 96L105 99ZM119 96L144 94L146 98L122 99ZM151 95L187 93L182 96L156 98ZM198 92L218 90L221 94L199 95ZM231 93L248 91L242 94Z');
});
// Fourth and fifth-tier palisades sit behind the hanging lamps.
hallShape(94006,p=>{
  p(ink,'M25 153L93 127L93 221L46 241Z');
  p('v/b87840/633119/361912','M29 155L90 134L87 218L50 236Z');
  for(const [x,y,k] of [[81,143,.84],[59,148,.87],[36,161,.97]]){
    p(ink,'M'+(x-12)+' '+y+'l21 -4 16 68 -19 8Z');
    p(wood,'M'+(x-9)+' '+y+'l17 -3 14 66 -14 5Z');
    p('d6964a','M'+(x-8)+' '+(y+3)+'l17 -3 1 5 -17 4Z');
    horn(p,x,y-2,k,x===36?.19:.03);
  }
  p(ink,'M14 186L36 167L45 178L25 199Z');p(wood,'M16 188L36 170L42 177L24 196Z');
  p(ink,oval(21,192,9,10));p('r/d89351/8e4826/552616',oval(21,192,7,8));
});
hallShape(94007,p=>{
  p(ink,'M3 175L25 168L48 228L28 241Z');
  p(wood,'M6 176L23 171L45 226L30 236Z');
  p('d48a44','M9 180L14 179L32 229ZM6 175L24 169L26 174L8 181Z');
  horn(p,15,171,1.04,.08);
  for(const [x,y] of [[10,191],[29,233]]){
    p(ink,oval(x,y,9,10));p('r/d08241/9f542c/572617',oval(x,y,7.5,8));
    p('f2a55b','M'+(x-6)+' '+y+'q2 -8 10 -6q-7 1 -10 6');
  }
});
hallShape(94017,p=>{
  p(ink,'M101 29Q87 29 78 53Q90 52 99 63L105 34L143 37L184 32L205 26L229 20L237 45Q242 34 255 35Q248 11 228 10L192 21L143 28Z');
  p(ember,'M101 32Q89 32 82 51Q92 51 98 58ZM104 32L144 30L190 23L227 13L229 19L194 29L145 35L105 34ZM232 14Q243 16 251 32Q243 31 237 39Z');
  p('ffad46','M87 45L93 36L98 35ZM236 17L246 27L241 26Z');
  for(const a of [[112,30,.62,-.3],[134,30,.43,-.25],[151,28,.62,-.24],[179,25,.73,.39],[194,23,.43,.5],[216,17,.56,.76]])horn(p,...a);
});
// Curved foundation: two staggered courses, with a lit lip on each stone.
hallShape(94001,p=>{
  p('20311e','M35 243Q38 207 61 206L91 195L164 212V272Q68 270 35 243');
  p('375147','M38 238L56 206L85 207L164 218V267Q50 261 38 238');
  const stone='r/94b39a/789e8d/436858/293e35';
  for(const [x,y,w,h] of [[39,220,25,23],[55,238,29,17],[76,244,30,18],[103,248,29,18],[131,250,33,20],
    [81,217,18,27],[98,221,15,25],[112,223,18,25],[130,225,17,24],[147,226,17,25]]){
    const q=(u,v)=>Math.round(x+w*u)+' '+Math.round(y+h*v);
    p(stone,'M'+q(.21,0)+'Q'+q(1,-.08)+' '+q(.97,.26)+'L'+q(1,.8)+'Q'+q(.84,1.1)+' '+q(.16,.92)+'Q'+q(-.1,.75)+' '+q(.21,0));
    p('a5c4ad','M'+q(.22,.08)+'L'+q(.77,.08)+'L'+q(.52,.22)+'L'+q(.25,.39)+'L'+q(.15,.6)+'Z');
    p('74953c','M'+q(.28,.54)+'L'+q(.54,.65)+'L'+q(.61,.81)+'L'+q(.23,.72)+'Z');
    p('e1efcb','M'+q(.25,.11)+'L'+q(.54,.09)+'L'+q(.27,.26)+'Z');
    p('90ad92','M'+q(.22,.84)+'Q'+q(.66,.94)+' '+q(.9,.72)+'L'+q(.84,.91)+'L'+q(.35,.93)+'Z');
  }
  p(ink,'M46 237L85 204L88 222L50 247ZM47 220L79 200L80 210L49 229');
  p('cd8846','M49 239L84 212L84 217L50 243ZM48 221L79 202L79 205L49 225Z');
  for(let i=0;i<6;i++)p('b77339','M'+(51+i*5)+' '+(225-i*3.4)+'l3 -2 1 7 -3 2Z');
  p(ink,'M78 167L164 159V230Q111 229 80 221Z');
  p('v/28453c/547971/89a694','M97 198L164 182V219L99 214Z');
  p('203831','M104 213L117 201L153 206L155 218Z');
  p('75401f','M93 216L164 219V227L93 220Z');
  p('f7bf74','M95 216L164 219V222L95 218Z');
  p(ink,'M79 184L97 182L99 219L84 224Z');
  p(wood,'M82 188L95 188L96 218L86 221Z');
  p('da9855','M85 195L90 216L87 219Z');
  // Lantern suspension and glowing glass
  p(ink,'M51 145L112 142V154L55 156Z');
  p('v/f8c576/ac6430/582310','M54 147L110 145V152L56 154Z');
  p('692310','M60 152H67V160H60ZM59 186H67V196H59Z');
  p('e58e2a','M61 154H64V159H61ZM62 189H64V194H62Z');
  p('8a2313',oval(63,174,16,16));p('r/ffff91/ffca13/ff6410/b92b10',oval(63,174,15,14));
  p('ff8b10','M62 161Q52 173 62 187Q47 175 62 161M65 161Q74 176 64 187Q78 173 65 161');
  p('fffa92',oval(61,171,4,5));p('ffcb39',oval(63,160,6,2));
  p('ffdf38','M50 170L53 165L55 167L52 176ZM73 168L76 174L73 179L72 174Z');
  // Bent ivory brackets and ribbed red awning
  p(ink,'M105 128L103 96Q101 80 126 80L132 86L130 94Q115 95 120 115L126 118L124 129Z');
  p(ivory,'M107 126L105 96Q103 83 125 83L127 92Q113 94 119 119L123 120L122 126Z');
  p('fff1d5','M107 98L108 88L122 84L123 87L112 93L111 108Z');
  p('895335','M106 99L110 95L115 96L112 99Z');
  p(ink,'M165 128Q112 118 96 134Q72 144 78 183Q82 201 99 192Q113 198 123 190Q139 196 165 187Z');
  p(ember,'M105 133Q77 140 80 180Q83 196 98 190Q90 152 105 133');
  p(ember,'M120 128Q91 130 98 186Q106 196 117 189Q111 155 120 128');
  p(ember,'M145 128Q113 124 116 183Q125 196 143 187L165 182V135Z');
  p('ad2a10','M84 185Q93 191 96 184L97 190Q87 194 84 185ZM99 185Q107 192 114 181L115 188Q105 194 99 185Z');
  p('ff7020','M85 170Q83 154 96 145L89 165ZM102 157Q102 146 109 141L106 155Z');
});
// Central crest with individually folded leaves, and the carved wooden tablet.
hallShape(94002,p=>{
  p('662214','M107 130L121 110L136 108L162 103L193 108L207 110L221 130L202 140L125 142Z');
  p('ad531d','M111 128L121 114L131 109L121 128ZM203 109L214 116L218 128L208 127Z');
  p(ink,'M120 150Q120 107 138 107Q164 98 192 108Q209 113 211 148Q210 155 191 153Q175 157 163 154Q151 158 138 153Q117 159 120 150');
  for(const [x,y] of [[123,117],[138,114],[155,112],[175,113],[192,116]]){
    p('h/904112/e49216/ffbd27/c67512/8e3913','M'+x+' '+y+'q8 -16 15 2l1 29q-6 5 -17 1Z');
    p('ffe26b','M'+(x+4)+' 136l3 9 -5 4Z');
  }
  for(const [x,y] of [[143,102],[184,100],[164,99]]){
    const a='M'+x+' '+y;
    p('344316',a+'q24 18 1 36q-23 -14 -1 -36');
    p('r/aee22c/79ac18/27551b','M'+x+' '+(y+4)+'q19 15 1 29q-18 -13 -1 -29');
    p('45701a','M'+x+' '+(y+6)+'l2 12 5 -5 -5 9 -1 11 -2 -11 -6 -7 6 3Z');
    p('ddeb53','M'+(x-2)+' '+(y+7)+'l-1 8 -4 1Z');
  }
  p('e78b1e','M126 137L128 128L128 145L125 149ZM142 144L145 137L147 147L142 150ZM161 140L169 136L168 148L161 146ZM181 136L185 143L182 147Z');
  p('371a0e','M131 176Q135 155 181 158Q196 158 198 173L200 205Q199 220 185 220L145 219Q129 217 131 176');
  p('v/e0a065/c8874d/8c4724/572417','M134 178Q138 157 185 161Q198 163 197 204Q196 218 183 217L146 216Q133 215 134 178');
  p('v/ffe2ae/eca363/ce763c','M137 177Q140 162 185 163Q194 164 194 202L186 213L146 212L137 203Z');
  p('ffedc9','M139 181Q139 164 183 164L191 170L177 167L147 172Z');
  p('ae592f','M137 199L149 212L141 210ZM186 211L194 195L194 205Z');
});
hallShape(94003,p=>p('4b230d','M143 177L149 176L148 172L155 170L157 176L163 175L163 181L154 182L153 186L161 186L159 200L153 210L147 207L153 194L151 193L147 199L141 196L147 183L143 184ZM169 168L176 170L175 173L188 174L187 180L171 179L169 182L174 183L173 185L185 184L185 190L179 190L178 193L188 193L187 199L177 199L169 211L162 208L169 199L163 200L163 194L171 193L172 190L169 190L166 193L161 190L166 184L162 183ZM181 199L189 205L185 211L177 204Z'));
hallShape(94018,p=>{
  for(const [x,y,k] of [[85,171,1],[96,169,1.15],[111,164,1.48]]){
    p('591c0a','M'+x+' '+y+'l'+(-5*k)+' '+(8*k)+'q-1 4 '+(11*k)+' 1Z');
    p('ff8522','M'+x+' '+(y+2)+'l'+(-2.5*k)+' '+(5*k)+'h'+(6*k)+'Z');
  }
});
// Original altar plate, Lv and number reel, split so the inscription can be centred.
clone(home,7117,94008,3);
shape(94009,p=>p('6d2412',word(0,0,.111)));
tags.push({...home.get(7117),id:94015,pt:home.get(7117).pt.slice(2)});
clip(94016,[place(94008,1,-209.8,-32.05),place(94009,2,-23.7,-5.65),
  place(94015,3,-206,-32.05),place(7059,4,17.1,-5.1,.49,'num')]);
const pair=(id,d)=>[place(id,d,-164,-272),place(id,d+1,164,-272,-1,'',1)];
const full=(id,d)=>place(id,d,-164,-272);
clip(94010,
  [...pair(94001,12),full(94002,14),full(94003,15)],
  pair(94004,3),
  [full(94005,5)],
  [...pair(94006,1),...pair(94018,20)],
  [full(94017,6),...pair(94007,24)]);
clone(home,7127,94011,2);clone(home,7128,94012,2);
const lettering=word(-11.85,-2.84,.162);
tags.push({id:94013,tp:2,Fs:[{tp:1,c:'#ffffff'}],Ls:home.get(7127).Ls,
  pt:[{da:lettering,ln:0},{da:lettering,fi:0}]});
clip(94014,[place(94011,1),place(94013,2)],[place(94012,1)]);
// Keep the three idle campaign poses separate from the village bundle.
// Remap the symbol IDs so a frozen first frame cannot replace fight animations.
const animals=lib('campaign-boss'), stills=new Map();
function pose(id){
  if(stills.has(id))return stills.get(id).id;
  const original=animals.get(id), copy={...original,id:95100+stills.size};
  stills.set(id,copy);
  if(original.Sf){
    copy.Sf=original.Sf.slice(0,original.Sf.findIndex(p=>p.tp===1)+1)
      .map(p=>p.id?{...p,id:String(pose(Number(p.id)))}:p);
  }
  return copy.id;
}
const portraits=[6598,6635,6709].map((id,i)=>({id:95001+i,tp:39,Sf:[place(pose(id),1),{tp:1}]}));
fs.writeFileSync(path.join(dir,'tags-family-boss.json'),JSON.stringify([...stills.values(),...portraits])+'\n');
// Use the same stage backdrop, gold header and caption/button shapes as the ranch.
for(const [n,id] of [[3182,94020],[3183,94021],[3359,94022],[3538,94023],[3152,94028]])clone(ranch,n,id);
// 3152 is drawn around its own origin; the offsets map its 136.1×57 box onto 94023's.
clip(94024,[place(94023,1)],[place(94028,1,67.85,26.25)]);
// One ranch panel, inset just below the header and above the footer buttons.
clip(94025,[place(94020,1,-.65,-.1),place(94021,2,1.5,-6.4,.591,'',.606),place(94022,3,.05,.25)]);
fs.writeFileSync(path.join(dir,'tags-family.json'),JSON.stringify(tags)+'\n');
