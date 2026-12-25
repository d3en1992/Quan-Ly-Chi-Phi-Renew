// Khuôn dùng chung cho MỌI màn: bảng, ô số, thanh lọc, phiếu nhập, khung menu. Màn nào cũng đi qua đây nên không lệch nhau được.
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const nod=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/gi,'d').toLowerCase();
const dot=n=>String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+$)/g,'.');
const M=n=>!n?'–':(n<0?'−':'')+dot(n);
const S=n=>{const a=Math.abs(n),g=n<0?'−':'';return !a?'0':a>=1e9?g+(a/1e9).toFixed(2).replace('.',',').replace(/,?0+$/,'')+' tỷ':g+Math.round(a/1e6)+' tr'};
const N1=n=>String(Math.round(n*100)/100).replace('.',',');
const I=n=>`<span class="ms" aria-hidden="true">${n}</span>`;
const P=(t,l)=>`<span class="pl ${t}">${esc(l)}</span>`;
const sum=(a,f)=>a.reduce((x,y)=>x+f(y),0);
// Nút: B('Thêm phiếu chi',{i:'add',p:1,sh:'phieuchi'})
const B=(l,o={})=>(o.sh&&!okSh(o.sh))||(o.go&&SM[o.go]&&!see(o.go))||(o.need&&!can(...o.need))||(o.w&&!can(CM,2))?hid(`nút ${l}`):`<button type="button" class="b ${o.p?'p':''} ${o.g?'g':''} ${o.d?'d':''} ${o.r?'row':''} ${o.x?'i':''}" ${o.sh?`data-sheet="${o.sh}"`:''} ${o.go?`data-go="${o.go}"`:''} ${o.t?`data-toast="${esc(o.t)}"`:''} ${o.a||''} ${o.x?`aria-label="${esc(l)}" title="${esc(l)}"`:''}>${o.i?I(o.i):''}${o.x?'':esc(l)}</button>`;
const bar=(v,c='')=>`<span class="br ${c||(v>=100?'ok':'')}" style="--v:${Math.max(0,Math.min(100,v))}%"><i></i>${v}%</span>`;
// Cột bảng: c('Giá trị','m'). Loại: t chữ, s tên đậm, x chữ phụ, m tiền, r tiền đỏ, g tiền xanh, l lãi/lỗ, n số, p nhãn, b thanh %. h=1: ẩn trên máy tính bảng
// p: mục quyền của cột. Không có quyền thì cột biến mất, các cột còn lại tự giãn ra
const c=(l,t='t',h=0,p='')=>({l,t,h,p});
const R='mrgln';
const cell=(k,v)=>k.t==='b'?bar(v):k.t==='p'?v:R.includes(k.t)?(k.t==='n'?N1(v):`<span class="${k.t==='r'&&v>0?'red':k.t==='g'&&v>0?'grn':k.t==='l'?(v<0?'red':'grn'):''}">${k.t==='l'&&v>0?'+':''}${M(v)}</span>`):esc(v??'–');
const strip=v=>String(v).replace(/<[^>]*>/g,' ');
// T: 1 khuôn bảng. Điện thoại tự đổi thành danh sách 2 dòng theo o.m={a:tên,b:số,c:[dòng phụ],s:nhãn,p:thanh}
function T(d,cols,rows,o={}){
  rows=scope(rows);const ok=k=>!k.p||can(k.p);cols.filter(k=>!ok(k)).forEach(k=>hid('cột '+k.l));
  if(o.act&&o.act!=='Lịch sử'&&o.sheet&&!okSh(o.sheet)){hid('nút '+o.act);o={...o,act:'',sheet:''}}if(o.acts!=null&&!o.acts.trim())o={...o,acts:''};
  if(!rows.length)return `<div class="em">${I('inbox')}<b>Chưa có dòng nào</b></div>`;
  const paid=r=>o.act==='Trả tiền'&&r[cols.length-1]===0;
  const at=(r,i)=>`data-row="${esc(nod(r.map(strip).join(' | ')+' '+(o.tag?o.tag(r):'')))}" data-v="${esc(JSON.stringify(r.map(v=>typeof v==='number'?v:0)))}" ${o.sheet?`data-sheet="${o.sheet}"`:''} ${o.go?`data-go="${o.go}"`:''}`;
  if(d==='phone'){let m=o.m||{a:0,b:cols.length-1,c:[1]};m={...m,c:m.c.filter(i=>ok(cols[i])),b:[].concat(m.b).find(i=>i!=null&&ok(cols[i])),p:m.p!=null&&ok(cols[m.p])?m.p:null};
    const li=r=>`<button type="button" class="li" ${at(r)}><span><span class="n">${esc(strip(r[m.a]))}</span>${m.b!=null?`<span class="v">${m.sh?S(r[m.b]):cell(cols[m.b],r[m.b])}</span>`:''}</span>${m.p!=null?bar(r[m.p]):''}<span class="d"><span>${m.c.map(i=>(cols[i].t==='m'||cols[i].t==='r'||cols[i].t==='g'?cols[i].l+' ':'')+(R.includes(cols[i].t)?strip(cell(cols[i],r[i])):esc(r[i]))).join(' · ')}</span>${m.s!=null?r[m.s]:''}${o.act&&!paid(r)?`<span class="b row">${o.act}</span>`:''}</span></button>`;
    let g='';return `<div class="ls" data-t>${rows.map(r=>{let h='';if(o.gr&&g!==o.gr(r)){g=o.gr(r);h=`<div class="gh">${esc(g)}</div>`}return h+li(r)}).join('')}<div class="em" data-none hidden>${I('search_off')}<b>Không có dòng nào khớp</b>Xóa bớt chữ tìm hoặc bộ lọc.</div></div>`}
  const V=cols.map((k,i)=>({...k,i})).filter(k=>ok(k)&&!(d==='tab'&&k.h));let g='';
  const cl=k=>R.includes(k.t)?'rt':k.t==='s'?'s':k.t==='x'?'e dim':k.t==='t'?'e':'';
  return `<div class="tw" data-t><table><thead><tr>${o.chk?'<th style="width:44px"><input type="checkbox" aria-label="Chọn tất cả" data-all></th>':''}${V.map(k=>`<th class="${R.includes(k.t)?'rt':''}">${k.l}</th>`).join('')}${o.act||o.acts?'<th></th>':''}</tr></thead><tbody>${rows.map(r=>{let h='';if(o.gr&&g!==o.gr(r)){g=o.gr(r);h=`<tr class="gr"><td colspan="20">${esc(g)}</td></tr>`}
    return h+`<tr ${at(r)}>${o.chk?`<td><input type="checkbox" data-one aria-label="Chọn ${esc(strip(r[0]))}"></td>`:''}${V.map(k=>`<td class="${cl(k)}">${cell(k,r[k.i])}</td>`).join('')}${o.act?`<td class="rt">${paid(r)?'':B(o.act,{r:1})}</td>`:o.acts?`<td class="rt">${o.acts}</td>`:''}</tr>`}).join('')}<tr data-none hidden><td colspan="20"><div class="em">${I('search_off')}<b>Không có dòng nào khớp</b>Xóa bớt chữ tìm hoặc bộ lọc.</div></td></tr></tbody>${o.foot?`<tfoot><tr>${o.chk?'<td></td>':''}${V.map((k,j)=>j===0?`<td><span data-cnt>${rows.length}</span> dòng</td>`:o.foot.includes(k.i)?`<td class="rt" data-s="${k.i}">${M(sum(rows,r=>r[k.i]))}</td>`:'<td></td>').join('')}${o.act||o.acts?'<td></td>':''}</tr></tfoot>`:''}</table></div>`}
// Ô số tổng. [nhãn, giá trị, màu, chú thích, mục quyền]. Ẩn ô nào thì các ô còn lại chia đều; hết ô thì cả dải biến mất; giá trị {s:cột,rows} thì tự tính lại khi lọc
const K=(d,a)=>{a=a.filter(x=>!x[4]||can(x[4])||hid('ô '+x[0])).map(x=>x[1]&&x[1].rows?[x[0],{...x[1],rows:scope(x[1].rows)},...x.slice(2)]:x);return !a.length?'':`<div class="kp k${a.length}">${a.map(([l,v,t,n])=>`<div><small>${l}</small><b class="${t||''}" ${v&&v.rows?`data-ks="${v.s}"`:''}>${v&&v.rows?M(sum(v.rows,r=>r[v.s])):v}</b>${n?`<small>${n}</small>`:''}</div>`).join('')}</div>`};
const sel=(l,op,cur)=>`<label class="c sel"><span>${l}</span><select data-f="${esc(l)}" aria-label="${l}">${op.map(x=>`<option ${x===cur?'selected':''}>${esc(x)}</option>`).join('')}</select>${I('expand_more')}</label>`;
// Thanh lọc: ô tìm luôn đứng đầu, rồi bộ lọc, rồi nút phụ. Điện thoại: ô tìm + nút Lọc
function TB(d,ph,fs=[],ex=''){
  const q=ph?`<label class="c q">${I('search')}<input data-q placeholder="${ph}" aria-label="${ph}" value="${esc(st.q)}"></label>`:'';
  if(d==='phone'){const on=fs.filter(([l,o])=>st.fl[l]&&st.fl[l]!==o[0]);return `<div class="tb">${q}${fs.length?B('Lọc'+(on.length?` (${on.length})`:''),{i:'tune',sh:'loc'}):''}${ex}</div>${on.length?`<div class="tb wrap">${on.map(([l])=>`<button type="button" class="chip" data-unf="${esc(l)}">${esc(l)}: ${esc(st.fl[l])} ${I('close')}</button>`).join('')}</div>`:''}`}
  return `<div class="tb">${q}${fs.map(([l,o])=>sel(l,o,st.fl[l])).join('')}${ex?`<span class="r tb">${ex}</span>`:''}</div>`}
const SG=(k,op,cur)=>`<div class="sg" role="group">${op.map(x=>`<button type="button" data-seg="${k}" data-val="${esc(x)}" aria-pressed="${x===cur}">${esc(x)}</button>`).join('')}</div>`;
const CD=(t,s,b,a='')=>`<section class="cd"><div class="ch"><h3>${t}</h3><small>${s||''}</small>${a}</div>${b}</section>`;
const HB=(a,f=S,cl='')=>{const m=Math.max(...a.map(x=>Math.abs(x[1])));return `<div class="cb"><div class="hb">${a.map(([l,v])=>`<span>${esc(l)}</span><span class="br ${cl}" style="--v:${Math.abs(v)/m*100}%"><i></i></span><b>${f(v)}</b>`).join('')}</div></div>`};
const INF=(t,i='info')=>`<div class="inf">${I(i)}<span>${t}</span></div>`;
const LOCK=(t,go)=>`<div class="cd"><div class="em">${I('computer')}<b>${t} mở trên máy tính</b>Mục này nhiều cột nên chỉ dùng trên máy tính hoặc máy tính bảng.${go||''}</div></div>`;
// Ô nhập: F([nhãn, loại, giá trị / danh sách, nửa hàng]). Nhãn có dấu * là bắt buộc. Loại: chu, dai, tien, so, ngay, chon, doan, tep, tich
function F([l,t='chu',v='',hf=0]){
  const w=hf?'hf':'w',rq=l.endsWith('*'),nm=l.replace(' *','').replace('*',''),a=`aria-label="${esc(nm)}" ${rq?'data-rq':''}`;
  if(t==='tich')return `<label class="ck ${w}"><input type="checkbox" ${v?'checked':''}>${esc(l)}</label>`;
  if(t==='doan')return `<div class="f ${w}"><span>${esc(l)}</span><div>${SG('f:'+l,v,st.seg['f:'+l]||v[0])}</div></div>`;
  if(t==='tep')return `<div class="f ${w}"><span>${esc(l)}</span><button type="button" class="up" data-toast="Mở máy ảnh hoặc chọn tệp">${I('add_a_photo')}Chụp hoặc chọn tệp</button></div>`;
  if(t==='ghi')return `<div class="${w}">${INF(l)}</div>`;
  const x={chu:`<div class="c"><input ${a} value="${esc(v)}"></div>`,dai:`<div class="c a"><textarea ${a}>${esc(v)}</textarea></div>`,tien:`<div class="c m"><input ${a} data-money inputmode="numeric" placeholder="0" value="${v?dot(v):''}"><small>đ</small></div>`,so:`<div class="c m"><input ${a} inputmode="decimal" placeholder="0" value="${esc(v)}"></div>`,ngay:`<div class="c"><input ${a} inputmode="numeric" placeholder="ngày/tháng/năm" value="${v||'25/12/2026'}">${I('calendar_today')}</div>`,chon:`<div class="c"><select ${a}>${(Array.isArray(v)?v:[]).map(z=>`<option value="${z.startsWith('Chọn')?'':esc(z)}">${esc(z)}</option>`).join('')}</select>${I('expand_more')}</div>`}[t];
  return `<label class="f ${w}"><span>${esc(l)}</span>${x}${rq?`<em>Chưa nhập ${esc(nm.toLowerCase())}</em>`:''}</label>`}
// Lưới nhập nhiều dòng: 1 khuôn cho Nhập nhanh, Hóa đơn chi tiết, Phiếu chi, Bảng quyết toán
function G(cols,rows,o={}){const L=rows.length;return `<div class="tw gd" data-grid><table style="min-width:${o.min||900}px"><thead><tr><th class="no">#</th>${cols.map(k=>`<th class="${'mn'.includes(k.t)?'rt':k.t==='k'?'ct':''}" style="${k.w?`width:${k.w}px`:''}">${k.l}</th>`).join('')}</tr></thead><tbody>${rows.map((r,i)=>`<tr><td class="no">${i+1}</td>${cols.map((k,j)=>k.t==='k'?`<td class="ct"><input type="checkbox" ${r[j]?'checked':''} aria-label="${k.l} dòng ${i+1}"></td>`:k.t==='ro'?`<td class="ro">${M(r[j])}</td>`:`<td><input data-g="${i},${j}" class="${'mn'.includes(k.t)?'rt':''}" ${k.t==='m'?'data-money inputmode="numeric"':''} ${k.sum?'data-tot':''} aria-label="${k.l} dòng ${i+1}" placeholder="${i>0&&k.l==='Ngày'?'như trên':''}" value="${k.t==='m'?(r[j]?dot(r[j]):''):esc(r[j]??'')}"></td>`).join('')}</tr>`).join('')}</tbody>${o.sum!=null?`<tfoot><tr><td></td>${cols.map((k,j)=>j===0?'<td style="padding-left:10px!important">Tổng</td>':j===o.sum?`<td class="ro" data-gt>${M(sum(rows,r=>r[j]||0))}</td>`:'<td></td>').join('')}</tr></tfoot>`:''}</table></div><details class="keys"><summary>Phím tắt trong bảng</summary><p><kbd>Enter</kbd> xuống dòng, <kbd>Tab</kbd> sang ô, <kbd>↑ ↓</kbd> di chuyển, <kbd>Ctrl C</kbd> <kbd>Ctrl V</kbd> chép dán với Excel, <kbd>Ctrl D</kbd> chép ô trên, kéo góc ô để điền xuống, <kbd>Ctrl Z</kbd> hoàn tác, <kbd>Ctrl S</kbd> lưu. Bảng nào cũng giống nhau.</p></details>`}
const g=(l,t='t',w=0,sum=0)=>({l,t,w,sum});
