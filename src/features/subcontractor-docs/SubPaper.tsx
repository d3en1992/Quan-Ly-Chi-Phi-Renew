// Tờ quyết toán thầu phụ khổ A4 (xem thử + in / lưu PDF). Chia trang dùng chung với tờ gửi khách (settlement-docs/Paper.tsx).
import { useMemo } from 'react';
import { PagedPaper, PrintArea, type PaperCols, type Unit } from '@/features/settlement-docs/Paper';
import { formatMoney } from '@/lib/format';
import type { SubDoc } from './model';

const qtyText = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 3 });
const WORK: PaperCols = [{ head: 'STT', width: '6.5%' }, { head: 'Công trình, công việc' }, { head: 'ĐVT', width: '7%' }, { head: 'KL', width: '8%' }, { head: 'Đơn giá', width: '12.5%' }, { head: 'Tiền công', width: '13.5%' }, { head: 'Đã ứng', width: '13.5%' }, { head: 'Còn lại', width: '13.5%' }];
const ADVANCE: PaperCols = [{ head: 'STT', width: '6.5%' }, { head: 'Công trình, nội dung' }, { head: 'Ngày', width: '16%' }, { head: 'Số tiền (đồng)', width: '22%' }];

function unitsOf(doc: SubDoc): Unit[] {
  const out: Unit[] = [{
    kind: 'block', node: (
      <>
        <div className="two"><div><b>{doc.company}</b></div><div><b>Cộng hòa xã hội chủ nghĩa Việt Nam</b><br /><b>Độc lập - Tự do - Hạnh phúc</b></div></div>
        <h1>{doc.title}</h1>
        <p><b>THẦU PHỤ: {doc.name}</b></p>
        <h3>A. TỔNG HỢP</h3>
        <table>
          <colgroup><col /><col style={{ width: '22%' }} /><col style={{ width: '22%' }} /></colgroup>
          <thead><tr><th>Nội dung</th><th>Số tiền (đồng)</th><th>Ghi chú</th></tr></thead>
          <tbody>{doc.summary.map((s) => <tr key={s.key} className={s.strong ? 'g' : undefined} data-sum={s.key}><td>{s.label}</td><td className="r">{formatMoney(s.amount)}</td><td className="c">{s.note}</td></tr>)}</tbody>
        </table>
        <p><i><b>Bằng chữ: {doc.words}.</b></i></p>
      </>
    ),
  }];
  for (const sec of doc.sections) {
    out.push({ kind: 'title', title: sec.title, node: null, cols: WORK });
    for (const g of sec.groups) {
      out.push({ kind: 'group', cols: WORK, node: <><td className="c">{g.no}</td><td colSpan={4}>{g.project}</td><td className="r">{formatMoney(g.work)}</td><td className="r">{formatMoney(g.paid)}</td><td className="r">{formatMoney(g.remaining)}</td></> });
      for (const l of g.lines) {
        out.push({ kind: 'item', cols: WORK, node: l.amount === null
          ? <><td /><td colSpan={7}><i>{l.name}</i></td></>
          : <><td /><td>{l.name}</td><td className="c">{l.unit}</td><td className="r">{l.qty === null ? '' : qtyText(l.qty)}</td><td className="r">{l.price === null ? '' : formatMoney(l.price)}</td><td className="r">{formatMoney(l.amount)}</td><td /><td /></> });
      }
    }
    out.push({ kind: 'total', cols: WORK, node: <><td colSpan={5} className="c">TỔNG CỘNG</td><td className="r">{formatMoney(sec.work)}</td><td className="r">{formatMoney(sec.paid)}</td><td className="r">{formatMoney(sec.remaining)}</td></> });
  }
  if (doc.advances.groups.length) {
    out.push({ kind: 'title', title: doc.advances.title, node: null, cols: ADVANCE });
    for (const g of doc.advances.groups) {
      out.push({ kind: 'group', cols: ADVANCE, node: <><td className="c">{g.no}</td><td colSpan={2}>{g.project}</td><td className="r">{formatMoney(g.total)}</td></> });
      for (const r of g.rows) out.push({ kind: 'item', cols: ADVANCE, node: <><td className="c">{r.no}</td><td>{r.note}</td><td className="c">{r.date}</td><td className="r">{formatMoney(r.amount)}</td></> });
    }
    out.push({ kind: 'total', cols: ADVANCE, node: <><td colSpan={3} className="c">TỔNG TIỀN ĐÃ ỨNG</td><td className="r">{formatMoney(doc.advances.total)}</td></> });
  }
  out.push({
    kind: 'sign', node: (
      <div className="sign">
        <div className="two"><div /><div><i>{doc.dateText}</i></div></div>
        <div className="two"><div><b>THẦU PHỤ</b><br /><i>(Ký, ghi rõ họ tên)</i></div><div><b>ĐẠI DIỆN CÔNG TY</b><br /><i>(Ký, ghi rõ họ tên)</i></div></div>
      </div>
    ),
  });
  return out;
}

export function SubPaper({ doc }: { doc: SubDoc }) {
  const units = useMemo(() => unitsOf(doc), [doc]);
  return <PagedPaper units={units} />;
}

/** Bản in: mỗi người bắt đầu ở tờ mới */
export const SubPrintCopies = ({ docs }: { docs: readonly SubDoc[] }) => <PrintArea>{docs.map((d) => <SubPaper key={d.id} doc={d} />)}</PrintArea>;
