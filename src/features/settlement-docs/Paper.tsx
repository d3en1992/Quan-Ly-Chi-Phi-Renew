// Tờ quyết toán gửi khách (xem thử + bản in / lưu PDF). Chỉ nhận CustomerDoc nên không có số nội bộ.
import { createPortal } from 'react-dom';
import { formatMoney } from '@/lib/format';
import type { CustomerDoc } from './model';

const qtyText = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 3 });

function Detail({ title, table }: CustomerDoc['up']) {
  if (!table.groups.length) return null;
  return (
    <>
      <h3>{title}</h3>
      <table>
        <colgroup><col style={{ width: '6.5%' }} /><col /><col style={{ width: '7.5%' }} /><col style={{ width: '8%' }} /><col style={{ width: '13%' }} /><col style={{ width: '14%' }} /><col style={{ width: '15%' }} /></colgroup>
        <thead><tr><th>STT</th><th>Nội dung công việc</th><th>ĐVT</th><th>KL</th><th>Đơn giá</th><th>Thành tiền</th><th>Ghi chú</th></tr></thead>
        {table.groups.map((g) => (
          <tbody key={g.no}>
            <tr className="g"><td className="c">{g.no}</td><td colSpan={4}>{g.name || 'CHI TIẾT'}</td><td className="r">{formatMoney(g.total)}</td><td /></tr>
            {g.items.map((it) => (
              <tr key={it.no}><td className="c">{it.no}</td><td>{it.name}</td><td className="c">{it.unit}</td><td className="r">{qtyText(it.qty)}</td><td className="r">{formatMoney(it.price)}</td><td className="r">{formatMoney(it.amount)}</td><td className="c">{it.note}</td></tr>
            ))}
          </tbody>
        ))}
        <tbody><tr className="g"><td colSpan={5} className="c">TỔNG CỘNG ({table.groups.map((g) => g.no).join(' + ')})</td><td className="r">{formatMoney(table.total)}</td><td /></tr></tbody>
      </table>
    </>
  );
}

export function Paper({ doc }: { doc: CustomerDoc }) {
  return (
    <article className="qt-paper" data-testid="qt-paper" lang="vi">
      <div className="two"><div><b>{doc.company}</b><br />{doc.docNo ? `Số: ${doc.docNo}` : ''}</div><div><b>Cộng hòa xã hội chủ nghĩa Việt Nam</b><br /><b>Độc lập - Tự do - Hạnh phúc</b></div></div>
      <h1>{doc.title}</h1>
      {doc.owner ? <p><b>CHỦ ĐẦU TƯ: {doc.owner}</b></p> : null}
      {doc.address ? <p>ĐỊA CHỈ: {doc.address}</p> : null}
      {doc.scope ? <p>HẠNG MỤC: {doc.scope}</p> : null}
      {doc.basis ? <p>CĂN CỨ: {doc.basis}</p> : null}
      <h3>A. TỔNG HỢP</h3>
      <table>
        <colgroup><col style={{ width: '6.5%' }} /><col /><col style={{ width: '20%' }} /><col style={{ width: '24%' }} /></colgroup>
        <thead><tr><th>STT</th><th>Nội dung</th><th>Số tiền (đồng)</th><th>Ghi chú</th></tr></thead>
        <tbody>{doc.summary.map((s) => <tr key={s.key} className={s.strong ? 'g' : undefined} data-sum={s.key}><td className="c">{s.no}</td><td>{s.label}</td><td className="r">{formatMoney(s.amount)}</td><td className="c">{s.note}</td></tr>)}</tbody>
      </table>
      <p><i><b>Bằng chữ: {doc.words}.</b></i></p>
      <Detail {...doc.up} />
      <Detail {...doc.down} />
      <div className="sign">
        <div className="two"><div /><div><i>{doc.dateText}</i></div></div>
        <div className="two"><div><b>ĐẠI DIỆN CHỦ ĐẦU TƯ</b><br /><i>(Ký, ghi rõ họ tên)</i></div><div><b>ĐẠI DIỆN ĐƠN VỊ THI CÔNG</b><br /><i>(Ký, ghi rõ họ tên)</i></div></div>
      </div>
    </article>
  );
}

/** Bản in nằm ngoài khung app: lúc in chỉ còn tờ giấy (CSS .qt-print ở index.css) */
export const PrintCopy = ({ doc }: { doc: CustomerDoc }) => createPortal(<div className="qt-print" aria-hidden><Paper doc={doc} /></div>, document.body);

export function printDoc(fileName: string) {
  const old = document.title;
  document.title = fileName; // trình duyệt lấy làm tên file PDF
  window.addEventListener('afterprint', () => { document.title = old; }, { once: true });
  window.print();
}
