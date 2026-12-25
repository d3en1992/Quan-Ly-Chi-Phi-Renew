// Trang xem mẫu: khung máy, chọn màn, phóng thu, nhận xét, 5 mục xem
{
const $=(q,r=document)=>r.querySelector(q),$$=(q,r=document)=>[...r.querySelectorAll(q)];
const SZ={pc:[1280,800],tab:[820,1100],phone:[390,800]},DN={pc:'Máy tính',tab:'Máy tính bảng',phone:'Điện thoại',all:'Cả ba khổ'};
window.st={dev:innerWidth>=900?'pc':'phone',scr:'hdtp',q:'',fl:{},seg:{},pq:{},sheet:null,big:false,view:'ban-mau',toast:''};
const box=(k,d)=>{const s=SC[k];return s.ph&&d!=='phone'?'danhba':k};
const KEYS=['login',...TABS.flatMap(t=>t.k==='ct'?['ct','ctd']:t.k==='qt'?['bangqt','qtsua','soqt','qttp']:t.s),'them'];
const grp=k=>k==='login'||k==='them'?'Chung':TABS.find(t=>t.k===SC[k].tab).l;
/* Vẽ 1 màn vào khung app */
function app(k,d,live=1){
  k=box(k,d);const s=SC[k],[w,h]=SZ[d],tab=TABS.find(t=>t.k===s.tab),x=s.lock&&d==='phone'?{body:LOCK(s.l)}:s.f(d);
  let sub='';
  if(x.st){sub=`<div class="st" role="tablist">${x.st[1].map(o=>`<button type="button" role="tab" data-seg="${x.st[0]}" data-val="${o}" aria-selected="${o===x.st[2]}">${o}</button>`).join('')}</div>`}
  else if(tab&&tab.s.length>1&&!s.back&&!(d==='phone'&&s.lock))sub=`<div class="st" role="tablist">${tab.s.filter(z=>!(d==='phone'&&SC[z].lock)).map(z=>`<button type="button" role="tab" data-go="${z}" aria-selected="${z===k}">${d==='phone'?SC[z].s||SC[z].l:SC[z].l}</button>`).join('')}</div>`;
  const pr=x.prim?B(x.prim.l,{p:1,i:x.prim.i,sh:x.prim.sh,go:x.prim.go,t:x.prim.t,a:x.prim.seg?`data-seg="${x.prim.seg}" data-val="${x.prim.val}"`:''}):'';
  const title=s.title?s.title():tab&&!(d==='phone'&&s.lock)?tab.l:s.l,back=s.back?`<button type="button" class="b i g" data-go="${s.back}" aria-label="Quay lại">${I('arrow_back')}</button>`:'';
  const sh=live&&st.sheet?sheet(st.sheet,k,d):'',to=live&&st.toast?`<div class="to" role="status">${esc(st.toast)}${/xóa/i.test(st.toast)?'<b>Hoàn tác</b>':''}</div>`:'';
  const main=`<div class="main" data-main="${k}">${d==='phone'?'':x.nohd?'':`<div class="hd">${back}<h2>${esc(title)}</h2>${x.act||''}${pr}</div>`}${x.info?`<div class="kh">${x.info}</div>`:''}${sub}${x.bar||''}${x.k||''}${x.body}</div>`;
  let inn;
  if(s.bare)inn=`<div class="col">${x.body}</div>`;
  else if(d==='phone'){const on={ct:0,cc:1,ai:2,cp:3}[s.tab]??4,top=on<4||k==='them';
    inn=`<div class="top">${top&&!back?'':back||`<button type="button" class="b i g" data-go="them" aria-label="Quay lại">${I('arrow_back')}</button>`}<h2>${esc(title)}</h2>${x.act||''}${s.back||s.lock?'':`<button type="button" class="b" data-sheet="nam">${YR}</button>`}<button type="button" class="b i g" data-sheet="tim" aria-label="Tìm mọi thứ">${I('search')}</button></div>${main}${pr?`<div class="pa">${pr}</div>`:''}<nav class="bn" aria-label="Thanh dưới">${[['construction','Công trình','ct'],['calendar_month','Chấm công','ccso'],['auto_awesome','Trợ lý AI','ai'],['payments','Chi phí','nhap'],['apps','Thêm','them']].map(([i,l,go],j)=>`<button type="button" class="${j===2?'ai':''}" data-go="${go}" ${j===on?'aria-current="page"':''}>${I(i)}${l}</button>`).join('')}</nav>`}
  else inn=`<nav class="nav" aria-label="Menu"><div class="logo"><i>${I('foundation')}</i><span><b>QLCP</b><small>Chi phí công trình</small></span></div>${NAV.map(t=>!t?'<hr>':t==='sp'?'<span class="sp"></span>':`<button type="button" data-go="${t.s[0]}" ${t.k===s.tab?'aria-current="page"':''}>${I(t.i)}<span>${d==='tab'?t.r||t.l:t.l}</span></button>`).join('')}</nav><div class="col"><div class="top"><button type="button" class="c" data-sheet="tim" style="cursor:pointer">${I('search')}<span class="dim">Tìm công trình, hóa đơn, công nhân</span></button><span class="sp"></span><span class="net">${d==='pc'?'Đang nối mạng':'Có mạng'}</span><button type="button" class="b" data-sheet="nam">${I('calendar_today')}${YR}</button><button type="button" class="b" data-toast="Tài khoản: đổi tên, mật khẩu, sáng / tối">${I('account_circle')}${d==='pc'?'Quản trị':''}</button></div>${main}</div>`;
  return `<div class="app ${d}" style="width:${w}px;height:${h}px" data-d="${d}" ${live?'':'inert aria-hidden="true"'}>${inn}${sh}${to}</div>`}
/* Bảng trượt: đầu, thân, chân giống nhau ở mọi phiếu */
function sheet(id,k,d){
  const wrap=(t,b,f,w='')=>`<button type="button" class="ov" data-close aria-label="Đóng bảng"></button><div class="sh ${w}" role="dialog" aria-label="${esc(t)}"><header><h3>${esc(t)}</h3><button type="button" class="b i g" data-close aria-label="Đóng">${I('close')}</button></header><div class="bd">${b}</div>${f?`<footer>${f}</footer>`:''}</div>`;
  if(id==='loc'){const fs=FS[k]||[];return wrap('Lọc',fs.map(([l,o])=>`<label class="f"><span>${l}</span><div class="c"><select data-f="${l}" aria-label="${l}">${o.map(z=>`<option ${st.fl[l]===z?'selected':''}>${esc(z)}</option>`).join('')}</select>${I('expand_more')}</div></label>`).join(''),`<button type="button" class="b" data-unf="*">Xóa lọc</button><span class="sp"></span><button type="button" class="b p" data-close>Xem kết quả</button>`)}
  if(id==='nam')return wrap('Năm làm việc',['2026','2025','2024','Tất cả năm'].map((y,i)=>`<button type="button" class="ln2" data-close>${i?I('radio_button_unchecked'):I('radio_button_checked')}<span>${y}</span></button>`).join(''));
  if(id==='tim')return wrap('Tìm mọi thứ',`<label class="c">${I('search')}<input placeholder="Gõ tên, số tiền, ngày" aria-label="Tìm mọi thứ" value="phong"></label><div class="cd">${[['construction',pn[2],'Công trình','ctd'],['payments','Xi măng 60 bao, 9.240.000','Hóa đơn 24/12/2026','tracuu'],['engineering','TP Điện Hòa, còn 66.000.000','Thầu phụ','hdtp']].map(([i,a,b,go])=>`<button type="button" class="ln2" data-go="${go}">${I(i)}<span>${esc(a)}<small>${b}</small></span></button>`).join('')}</div>${B('Hỏi AI khi không tìm thấy',{i:'auto_awesome',go:'ai'})}`);
  if(id==='tbviec')return wrap(TB_[st.tb??0][0],[['edit','Sửa số lượng, tình trạng','suatb'],['swap_horiz','Chuyển đi nơi khác','chuyentb']].map(([i,l,s])=>`<button type="button" class="ln2" data-sheet="${s}">${I(i)}<span>${l}</span>${I('chevron_right')}</button>`).join(''));
  if(id==='zalo')return wrap('Phiếu lương Zalo',`<div class="c a" style="height:260px"><textarea aria-label="Nội dung phiếu lương">Tuần 20/12 – 26/12/2026\n${pn[2]}\n\n${TS.map(r=>`${r[0]}: ${N1(dsum(r))} công × ${M(r[2])} = ${M(dsum(r)*r[2])}`).join('\n')}\n\nTổng: ${M(tot())} đ</textarea></div>`,`<span class="sp"></span>${B('Chép để gửi',{p:1,i:'content_copy',t:'Đã chép phiếu lương'})}`);
  if(id==='khac'||id==='khacc')return wrap('Việc khác',(id==='khac'?[['request_quote','Lập quyết toán'],['edit','Sửa công trình'],['check_circle','Đổi trạng thái'],['delete','Xóa công trình']]:[['content_copy','Chép tuần'],['content_paste','Dán tuần'],['chat','Phiếu lương Zalo'],['add_card','Phụ cấp, HĐ lẻ, nội dung']]).map(([i,l])=>`<button type="button" class="ln2 ${i==='delete'?'red':''}" data-toast="${l}">${I(i)}<span>${l}</span></button>`).join(''));
  if(id==='xoa')return wrap('Hỏi lại trước khi xóa',`<div class="em">${I('warning')}<b>Xóa hẳn dữ liệu này?</b>Không lấy lại được sau khi xóa.</div>`,`<span class="sp"></span><button type="button" class="b" data-close>Hủy</button><button type="button" class="b d" data-toast="Đã xóa (bản mẫu)">Xóa hẳn</button>`);
  if(id.startsWith('so:')){const [i,j]=id.slice(3).split(',');return wrap(`Số công: ${TS[i][0]}, ${DL[j]}`,F(['Số công (được số lẻ, ví dụ 1,3)','so',N1(TS[i][3][j])]).replace('<input','<input data-odd="'+i+','+j+'"')+`<div class="cps">${['0','0,5','0,75','1','1,3','1,5','2'].map(v=>`<button type="button" data-setodd="${v}">${v}</button>`).join('')}</div>`,`<span class="sp"></span><button type="button" class="b" data-close>Hủy</button><button type="button" class="b p" data-okodd>${I('check')}Xong</button>`)}
  const [t,f,w,del]=typeof SH[id]==='function'?SH[id]():SH[id];return wrap(t,f.map(F).join(''),`${del?B('Xóa',{d:1,i:'delete',t:'Đã xóa, đưa vào Thùng rác'}):''}<span class="sp"></span>${d==='phone'?'':'<button type="button" class="b" data-close>Hủy</button>'}<button type="button" class="b p" data-save>${I('save')}Lưu</button>`,w)}
/* Bộ lọc của từng màn: ghi lại khi TB vẽ, để phiếu Lọc trên điện thoại dùng */
const FS={},TB0=TB;let cur='';TB=(d,p,fs,ex)=>{FS[cur]=fs||[];return TB0(d,p,fs,ex)};
const app0=app;app=(k,d,l)=>{cur=box(k,d);return app0(k,d,l)};
function filt(){$$('#fr .app').forEach(a=>{const q=nod(st.q),fs=Object.entries(st.fl).filter(([,v])=>v&&v!=='Tất cả').map(([,v])=>nod(v));
  const all=$$('[data-row]',a);if(!all.length)return;const ok=all.filter(r=>{const y=r.dataset.row.includes(q)&&fs.every(f=>r.dataset.row.includes(f));r.hidden=!y;return y});
  $$('[data-t]',a).forEach(t=>{const vis=$$('[data-row]',t).filter(r=>!r.hidden),n=$('[data-none]',t),vs=vis.map(r=>JSON.parse(r.dataset.v));if(n)n.hidden=vis.length>0;
    $$('.gr,.gh',t).forEach(g=>{let e=g.nextElementSibling,s=0;while(e&&!e.matches('.gr,.gh')){if(e.dataset.row!=null&&!e.hidden)s=1;e=e.nextElementSibling}g.hidden=!s});
    if(t.matches('div:not(.tw):not(.ls)'))t.hidden=!vis.length;
    $$('[data-s]',t).forEach(e=>e.textContent=M(sum(vs,v=>v[e.dataset.s]||0)));$$('[data-cnt]',t).forEach(e=>e.textContent=vis.length)});
  const ft=$('[data-t]',a);if(ft){const vs=$$('[data-row]',ft).filter(r=>!r.hidden).map(r=>JSON.parse(r.dataset.v));$$('[data-ks]',a).forEach(e=>e.textContent=M(sum(vs,v=>v[e.dataset.ks]||0)));$$('.kp [data-cnt]',a).forEach(e=>e.textContent=vs.length)}})}
/* Vẽ sân khấu */
const LS='qlcp-dong-bo-v1';let fb={};try{fb=JSON.parse(localStorage.getItem(LS)||'{}')}catch{}
const save=()=>{try{localStorage.setItem(LS,JSON.stringify(fb))}catch{}};
const why=k=>{const n=SC[k].n,b=(t,i,a)=>a.length?`<div><h3>${I(i)}${t}</h3><ul>${a.map(x=>`<li>${x}</li>`).join('')}</ul></div>`:'',f=fb[k]||{};
 return `<div class="why"><h2>${esc(SC[k].l)}</h2><div class="w3">${b('Đổi','edit',n.d)}${b('Giữ nguyên','lock',n.g)}${b('Lấy từ Anti','lightbulb',n.a)}</div><div class="fb"><div class="ro"><button type="button" data-fb="ok" aria-pressed="${f.v==='ok'}">Được</button><button type="button" data-fb="sua" aria-pressed="${f.v==='sua'}">Cần sửa</button><button type="button" id="cpy">Chép mọi nhận xét</button></div><textarea id="nx" aria-label="Nhận xét màn này" placeholder="Anh ghi chỗ muốn sửa ở màn này">${esc(f.t||'')}</textarea><small id="fbs">Đã xem ${KEYS.filter(k=>fb[k]?.v).length}/${KEYS.length} màn. Nhận xét chỉ lưu trên máy này: bấm Chép rồi dán vào khung chat cho em.</small></div></div>`};
function stage(keep){
  const sc=keep?$$('#fr [data-main]').map(e=>e.scrollTop):[],tx=keep?$$('#fr .tw').map(e=>e.scrollLeft):[],sb=$('#fr .sh .bd')?.scrollTop||0;
  const ds=st.dev==='all'?['pc','tab','phone']:[st.dev],W=$('#sgw').clientWidth,side=innerWidth>=1040&&(st.dev==='phone'||st.dev==='tab');
  $('#stage').classList.toggle('side',side);$('#fr').classList.toggle('big',st.big||(st.dev==='all'&&W<700));
  const gap=24*(ds.length-1),full=sum(ds,d=>SZ[d][0]);let z=st.big?1:Math.min(1,(W-gap-(st.dev==='pc'?0:18))/full);if(st.dev==='tab'&&!st.big)z=Math.min(z,.78);if(st.dev==='all'&&W<700&&!st.big)z=.42;
  $('#fr').innerHTML=ds.map(d=>`<div class="box" style="width:${SZ[d][0]*z}px;height:${SZ[d][1]*z}px;${d==='pc'?'':'margin:9px'}">${app(st.scr,d).replace('style="','style="transform:scale('+z+');')}</div>`).join('');
  $('#side').innerHTML=side?why(st.scr):'';$('#under').innerHTML=side?'':why(st.scr);
  $$('#dv button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.dev===st.dev));$('#pick').value=st.scr;$('#zoom').setAttribute('aria-pressed',st.big);$('#zoom').innerHTML=I(st.big?'zoom_out_map':'zoom_in');$('#zoom').title=st.big?'Vừa khung':'Cỡ thật';$('#zoom').setAttribute('aria-label',$('#zoom').title);
  filt();if(keep){$$('#fr [data-main]').forEach((e,i)=>e.scrollTop=sc[i]||0);$$('#fr .tw').forEach((e,i)=>e.scrollLeft=tx[i]||0);if($('#fr .sh .bd'))$('#fr .sh .bd').scrollTop=sb}}
function go(k){if(k!==st.scr){st.q='';st.fl={}}st.scr=k;st.sheet=null;stage()}
let tt;const toast=t=>{st.toast=t;st.sheet=null;stage(1);clearTimeout(tt);tt=setTimeout(()=>{st.toast='';$$('#fr .to').forEach(e=>e.remove())},2600)};
/* Tất cả màn */
let gd=innerWidth>=900?'pc':'phone';
function gal(){const gw={pc:Math.min(560,Math.max(300,($('#gal').clientWidth-20)/ (innerWidth>1100?3:innerWidth>720?2:1)-14)),tab:260,phone:innerWidth<480?($('#gal').clientWidth-20)/2:210}[gd],z=gw/SZ[gd][0];let g='';
  $('#gal').style.setProperty('--gw',gw+'px');$$('#gdv button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.gd===gd));const q=st.q,f=st.fl;st.q='';st.fl={};
  $('#gal').innerHTML=KEYS.filter(k=>!(SC[k].ph&&gd!=='phone')&&!(gd==='phone'&&SC[k].lock)).sort((a,b)=>(grp(a)==='Chung'?0:1)-(grp(b)==='Chung'?0:1)).map(k=>{let h='';if(grp(k)!==g){g=grp(k);h=`<h3>${g}</h3>`}return h+`<a href="#m-${k}" data-k="${k}"><div class="box" style="width:${gw}px;height:${SZ[gd][1]*z}px">${app(k,gd,0).replace('style="','style="transform:scale('+z+');')}</div>${esc(SC[k].l)}</a>`}).join('')+(gd==='phone'?`<h3>Mở trên máy tính</h3><p style="grid-column:1/-1;margin:0">${KEYS.filter(k=>SC[k].lock).map(k=>SC[k].l).join(', ')}.</p>`:'');st.q=q;st.fl=f}
/* Đường dẫn */
function route(){const h=location.hash.slice(1),m=h.startsWith('m-')&&SC[h.slice(2)]?h.slice(2):'';st.view=m?'ban-mau':['ban-mau','tat-ca','quy-tac','anti','lo-trinh'].includes(h)?h:'ban-mau';
  $$('[data-view]').forEach(e=>e.hidden=e.dataset.view!==st.view);$$('.vw a').forEach(a=>a.hash==='#'+st.view?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));const vw=$('.vw'),va=$('.vw [aria-current]');vw.scrollLeft=va.offsetLeft-vw.offsetLeft-60;
  if(m){st.q='';st.fl={};st.sheet=null;st.scr=m;if(st.dev!=='all'&&gd!==st.dev)st.dev=gd}if(st.view==='ban-mau')stage();if(st.view==='tat-ca')gal();if(m)$('#stage').scrollIntoView()}
$('#pick').innerHTML=[...new Set(KEYS.map(grp))].map(g=>`<optgroup label="${g}">${KEYS.filter(k=>grp(k)===g).map(k=>`<option value="${k}">${SC[k].l}</option>`).join('')}</optgroup>`).join('');
const step=n=>go(KEYS[(KEYS.indexOf(st.scr)+n+KEYS.length)%KEYS.length]);
document.addEventListener('click',e=>{const b=e.target.closest('button,[data-sheet],[data-go]');if(!b)return;const x=b.dataset;
  if(b.id==='prev')return step(-1);if(b.id==='next')return step(1);if(b.id==='zoom'){st.big=!st.big;return stage()}
  if(x.dev){st.dev=x.dev;gd=x.dev==='all'?gd:x.dev;return stage()}if(x.gd){gd=x.gd;return gal()}
  if(x.fb){const f=fb[st.scr]=fb[st.scr]||{};f.v=f.v===x.fb?'':x.fb;save();return stage(1)}
  if(b.id==='cpy'){const t=KEYS.filter(k=>fb[k]&&(fb[k].v||fb[k].t)).map(k=>`${grp(k)} / ${SC[k].l}: ${fb[k].v==='ok'?'Được':fb[k].v==='sua'?'Cần sửa':''}${fb[k].t?' - '+fb[k].t:''}`).join('\n')||'Chưa có nhận xét';navigator.clipboard.writeText(t).then(()=>$('#fbs').textContent='Đã chép. Anh dán vào khung chat cho em.').catch(()=>$('#fbs').textContent=t);return}
  const a=b.closest('#fr .app');if(!a)return;
  if(e.target.matches('input[type=checkbox],input[type=radio]')&&!x.go)return;
  if('close'in x){st.sheet=null;return stage(1)}
  if(x.unf){if(x.unf==='*')st.fl={};else delete st.fl[x.unf];return stage(1)}
  if('save'in x){let bad=0;$$('[data-rq]',a).forEach(i=>{const m=!i.value||i.value==='0';i.closest('.f').classList.toggle('bad',m);if(m&&!bad++)i.focus()});return bad?0:toast('Đã lưu (bản mẫu, không ghi dữ liệu thật)')}
  if(x.setodd){$('[data-odd]',a).value=x.setodd;return}
  if('okodd'in x){const i=$('[data-odd]',a),[r,j]=i.dataset.odd.split(','),v=parseFloat(i.value.replace(',','.'));if(v>=0&&v<=5)TS[r][3][j]=v;st.sheet=null;return stage(1)}
  if(x.ts){const [i,j]=x.ts.split(','),v=TS[i][3][j];if(![0,.5,1].includes(v))st.sheet='so:'+x.ts;else TS[i][3][j]=v===1?.5:v===.5?0:1;return stage(1)}
  if(x.pq){const [i,v]=x.pq.split(',').map(Number);st.pq[i]=(v+1)%4;return stage(1)}
  if('oneOf'in x){[...b.parentNode.children].forEach(y=>y.setAttribute('aria-pressed',y===b));return}
  if(x.seg){st.seg[x.seg]=x.val;if(x.seg.startsWith('f:')){[...b.parentNode.children].forEach(y=>y.setAttribute('aria-pressed',y===b));return}st.q='';st.fl={};return stage()}
  const rw=b.closest('[data-row]')?.dataset.row||'';if(x.go==='ctd'){const i=PJ.findIndex(p=>rw.startsWith(nod(p[0])));st.ct=i<0?2:i}
  if(['tbviec','suatb','chuyentb'].includes(x.sheet)&&!b.closest('.sh')){const i=TB_.findIndex(r=>rw.startsWith(nod(r[0])));st.tb=i<0?null:i}
  if(x.sheet){st.sheet=x.sheet;return stage(1)}if(x.go)return go(x.go);if(x.toast)return toast(x.toast)});
document.addEventListener('submit',e=>{e.preventDefault()});
document.addEventListener('input',e=>{const i=e.target,x=i.dataset;if(i.id==='nx'){(fb[st.scr]=fb[st.scr]||{}).t=i.value;return save()}
  if('money'in x){const v=i.value.replace(/\D/g,'');i.value=v?dot(+v):''}
  if('q'in x){st.q=i.value;$$('#fr [data-q]').forEach(o=>o!==i&&(o.value=st.q));filt()}
  if('tot'in x){const g=i.closest('[data-grid]'),t=$('[data-gt]',g);if(t)t.textContent=M(sum($$('[data-tot]',g),o=>+o.value.replace(/\D/g,'')))}
  i.closest?.('.f.bad')?.classList.remove('bad')});
document.addEventListener('change',e=>{const i=e.target,x=i.dataset;if(i.id==='pick')return go(i.value);if(x.f){st.fl[x.f]=i.value;$$(`#fr select[data-f="${x.f}"]`).forEach(o=>o.value=i.value);if(st.sheet!=='loc'&&st.dev!=='all')filt();else stage(1)}
  if('all'in x)$$('[data-one]',i.closest('table')).forEach(o=>o.checked=i.checked)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&st.sheet){st.sheet=null;return stage(1)}const g=e.target.dataset?.g;if(g&&['Enter','ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();const [r,c]=g.split(',').map(Number);$(`[data-g="${r+(e.key==='ArrowUp'?-1:1)},${c}"]`,e.target.closest('[data-grid]'))?.focus()}});
/* Quy tắc: vẽ bằng chính khuôn của app */
$('#mau-o').innerHTML=`<div class="app pc" style="display:grid">${F(['Công trình *','chon',PJC])}${F(['Số tiền *','tien',12.5e6])}${F(['Ngày','ngay'])}${F(['Loại thu','doan',['Tạm ứng','Giai đoạn','Khác']])}${F(['Thầu phụ *','chon',['Chọn thầu phụ…']]).replace('class="f w"','class="f w bad"')}</div>`;
$('#mau-n').innerHTML=`<div class="app pc" style="display:grid"><div class="tb">${B('Thêm phiếu chi',{p:1,i:'add'})}</div><div class="tb">${B('Tải Excel',{i:'download'})}${B('Hủy',{g:1})}${B('Xóa',{d:1,i:'delete'})}</div><div class="tb">${P('g','Xong, đã trả')}${P('w','Cần để ý')}${P('r','Lỗi, đã khóa')}${P('b','Đang làm')}${P('','Bình thường')}</div></div>`;
$('#mau-d').innerHTML=`<div class="app phone" style="display:grid">${T('phone',[c('Ngày'),c('Tên','s'),c('CT'),c('','x'),c('GT','m'),c('Đã trả','m'),c('%','b'),c('Còn','r')],SB.slice(0,2),{m:{a:1,b:7,c:[2],p:6},act:'Trả tiền'})}</div>`;
let rz;addEventListener('resize',()=>{clearTimeout(rz);rz=setTimeout(()=>{if(document.activeElement?.closest?.('#fr,.fb'))return;st.view==='ban-mau'?stage(1):st.view==='tat-ca'&&gal()},150)});
addEventListener('hashchange',route);route();
}
