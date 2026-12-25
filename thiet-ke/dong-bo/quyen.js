// Ẩn / hiện theo vai trò: MỘT chỗ duy nhất. Menu, tab con, ô số, cột bảng, nút, phiếu đều hỏi can() ở đây, không màn nào tự quyết.
const LV=['Ẩn','Xem','Nhập','Toàn quyền'],ROLES=['Admin','Giám đốc','Quản lý','Kế toán','Chỉ xem'];
// [khóa, tên mục, nhóm theo menu, mức của Giám đốc / Quản lý / Kế toán / Chỉ xem, những gì ẩn hiện theo mục này]
const MODS=[
['projects','Công trình','Công trình',[3,3,1,1],'Danh sách, trang chi tiết, số Đã chi'],
['timesheets','Chấm công, tạm ứng','Chấm công',[3,3,2,0],'Tab Chấm công, tab con Chấm công trong công trình'],
['expenses','Nhập chi phí','Chi phí',[3,3,2,0],'Màn Nhập, nút sửa hóa đơn'],
['expense_stats','Tra cứu chi phí','Chi phí',[3,3,1,1],'Màn Tra cứu, tab con Hóa đơn trong công trình'],
['payables','Công nợ thầu phụ, NCC','Thầu phụ & NCC',[3,3,1,0],'Hai màn công nợ, số Còn phải trả ở Công trình'],
['payments','Phiếu chi','Thầu phụ & NCC',[3,3,2,0],'Màn Phiếu chi, mọi nút Trả tiền'],
['equipment','Thiết bị','Thiết bị',[3,3,0,0],'Tab Thiết bị, tab con Thiết bị trong công trình'],
['revenue','Hợp đồng, thu tiền','Hợp đồng & Thu',[3,0,0,0],'Giá trị hợp đồng, Đã thu, Còn phải thu ở mọi trang'],
['settlements','Quyết toán','Quyết toán',[3,3,0,0],'Bảng và sổ quyết toán, nút Lập quyết toán'],
['profit','Lãi / lỗ','Lợi nhuận',[3,0,0,0],'Tab Lợi nhuận, số Lãi / lỗ ở Công trình, giá gốc và lời ở Quyết toán'],
['cost_allocation','Định mức','Định mức',[3,3,0,0],'Tỉ trọng, so sánh, cấu hình nhóm'],
['drawings','Tối ưu bản vẽ','Tối ưu bản vẽ',[3,0,0,0],'Gửi bản vẽ, chi phí AI'],
['dashboard','Dashboard','Dashboard',[3,0,0,0],'Đang tắt cho cả công ty'],
['contacts','Danh bạ','Cài đặt',[3,3,1,0],'Khách hàng, công nhân, NCC, thầu phụ'],
['catalog','Danh mục, sao lưu','Cài đặt',[1,1,0,0],'Danh sách dùng chung, thông tin công ty'],
['accounts','Tài khoản, phân quyền','Cài đặt',[0,0,0,0],'Chỉ Admin']];
const SPQ=[['sdt','Xem số điện thoại, CCCD',[1,1,0,0]],['others','Sửa, xóa dòng người khác nhập',[1,1,0,0]],['purge','Xóa hẳn trong Thùng rác',[1,0,0,0]],['all','Xem mọi công trình',[1,1,1,0]]];
// Màn nào thuộc mục quyền nào
const SM={ct:'projects',ctd:'projects',nhap:'expenses',tracuu:'expense_stats',ccso:'timesheets',ccluong:'timesheets',ccung:'timesheets',hdtp:'payables',ncc:'payables',phieuchi:'payments',thietbi:'equipment',hdchinh:'revenue',thutien:'revenue',hoso:'revenue',bangqt:'settlements',qtsua:'settlements',soqt:'settlements',loinhuan:'profit',titrong:'cost_allocation',dinhmuc:'cost_allocation',cauhinh:'cost_allocation',bvcn:'drawings',bvviec:'drawings',bvcp:'drawings',dash:'dashboard',ai:'ai',danhba:'contacts',danhmuc:'catalog',taikhoan:'accounts',phanquyen:'accounts',xuat:'xuat',thungrac:'rac'};
// Phiếu nào cần mức nào mới được GHI. Chỉ có mức Xem thì vẫn mở được nhưng khóa ô, không có nút Lưu
const SHP={phieuchi:['payments',2],phieuthu:['revenue',2],hdthauphu:['payables',2],hopdong:['revenue',2],quyettoan:['settlements',2],hoadon:['expenses',2],tamung:['timesheets',2],congtrinh:['projects',2],lienhe:['contacts',2],thietbi:['equipment',2],thietbict:['equipment',2],suatb:['equipment',2],chuyentb:['equipment',2],taikhoan:['accounts',2],hoso:['revenue',2],banve:['drawings',2],luat:['cost_allocation',2],danhmuc:['catalog',2],vaitro:['accounts',2],themtho:['timesheets',2],khac:['projects',2],khacc:['timesheets',2],xoa:['purge',1]};
const QP0=()=>({lv:{},sp:{},off:{dashboard:1}});let QP=QP0();
const lvOf=(r,m)=>{if(QP.off[m])return 0;const i=ROLES.indexOf(r);return i<1?3:QP.lv[r+'|'+m]??MODS.find(x=>x[0]===m)[3][i-1]};
const spOf=(r,k)=>{const i=ROLES.indexOf(r);return i<1?1:QP.sp[r+'|'+k]??SPQ.find(x=>x[0]===k)[2][i-1]};
const can=(m,l=1,r=st.role)=>{if(!m)return true;const any=(a,n)=>a.some(k=>lvOf(r,k)>=n),K0=MODS.map(x=>x[0]).filter(k=>k!=='accounts');
  if(m==='ai')return any(['expenses','payments','revenue','timesheets','payables','contacts'],2);
  if(m==='xuat'||m==='rac')return any(K0,2);
  if(SPQ.some(x=>x[0]===m))return !!spOf(r,m);return lvOf(r,m)>=l};
const see=k=>can(SM[k]),okSh=id=>!SHP[id]||can(...SHP[id]);
// Ghi lại thứ vừa bị ẩn để trang xem mẫu kể cho anh biết
const HID=new Set(),hid=t=>{HID.add(t);return ''};let CM='';
// Tài khoản chỉ được giao vài công trình: dòng của công trình khác biến mất ở mọi bảng, số tổng tính lại theo
const mine=n=>can('all')||n===pn[1]||n===pn[2],pjs=()=>PJ.filter(p=>mine(p[0])),MP=()=>pn.filter(mine),CTS=()=>['Tất cả',...MP()];
const scope=rows=>can('all')?rows:rows.filter(r=>!r.some(v=>typeof v==='string'&&pn.includes(v)&&!mine(v)));
