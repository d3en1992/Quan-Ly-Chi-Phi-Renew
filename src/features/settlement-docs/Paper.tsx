// Tờ quyết toán gửi khách (xem thử + bản in / lưu PDF). Chỉ nhận CustomerDoc nên không có số nội bộ.
// Tự chia thành từng tờ A4 (paginate.ts): đo chiều cao từng dòng trên 1 bản ẩn rồi vẽ lại theo trang.
// Lề nằm trong tờ, @page để lề 0 → trình duyệt không còn chỗ in ngày giờ / đường dẫn ở đầu và chân trang.
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { formatMoney } from '@/lib/format';
import type { CustomerDoc } from './model';
import { paginate, type PageUnit } from './paginate';

const qtyText = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 3 });
/** Phần dùng được của tờ A4 (297 − lề 2 × 12) trừ 3 mm dự phòng sai số */
const PAGE_MM = 270;

/** Cột của 1 bảng: tên + bề rộng (bỏ trống = phần còn lại) */
export type PaperCols = readonly { head: string; width?: string }[];
export type Unit = { kind: PageUnit['kind']; node: ReactNode; title?: string; /** Bảng của dòng này (mặc định: 7 cột công việc) */ cols?: PaperCols };
const WORK_COLS: PaperCols = [{ head: 'STT', width: '6.5%' }, { head: 'Nội dung công việc' }, { head: 'ĐVT', width: '7.5%' }, { head: 'KL', width: '8%' }, { head: 'Đơn giá', width: '13%' }, { head: 'Thành tiền', width: '14%' }, { head: 'Ghi chú', width: '15%' }];

function unitsOf(doc: CustomerDoc): Unit[] {
  const out: Unit[] = [{
    kind: 'block', node: (
      <>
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
      </>
    ),
  }];
  for (const { title, table } of [doc.up, doc.down]) {
    if (!table.groups.length) continue;
    out.push({ kind: 'title', title, node: null });
    for (const g of table.groups) {
      out.push({ kind: 'group', node: <><td className="c">{g.no}</td><td colSpan={4}>{g.name || 'CHI TIẾT'}</td><td className="r">{formatMoney(g.total)}</td><td /></> });
      for (const it of g.items) out.push({ kind: 'item', node: <><td className="c">{it.no}</td><td>{it.name}</td><td className="c">{it.unit}</td><td className="r">{qtyText(it.qty)}</td><td className="r">{formatMoney(it.price)}</td><td className="r">{formatMoney(it.amount)}</td><td className="c">{it.note}</td></> });
    }
    out.push({ kind: 'total', node: <><td colSpan={5} className="c">TỔNG CỘNG ({table.groups.map((g) => g.no).join(' + ')})</td><td className="r">{formatMoney(table.total)}</td><td /></> });
  }
  out.push({
    kind: 'sign', node: (
      <div className="sign">
        <div className="two"><div /><div><i>{doc.dateText}</i></div></div>
        <div className="two"><div><b>ĐẠI DIỆN CHỦ ĐẦU TƯ</b><br /><i>(Ký, ghi rõ họ tên)</i></div><div><b>ĐẠI DIỆN ĐƠN VỊ THI CÔNG</b><br /><i>(Ký, ghi rõ họ tên)</i></div></div>
      </div>
    ),
  });
  return out;
}

/** Vẽ các mục from..to; dòng liền nhau gom vào 1 bảng, trang bắt đầu giữa bảng thì lặp lại hàng tiêu đề cột */
function Flow({ units, from, to }: { units: Unit[]; from: number; to: number }) {
  const out: ReactNode[] = [];
  let i = from;
  while (i < to) {
    const u = units[i]!;
    if (u.kind === 'block' || u.kind === 'sign') { out.push(<div key={i} data-u={i}>{u.node}</div>); i++; continue; }
    const start = i;
    if (u.kind === 'title') i++;
    const rows: ReactNode[] = [];
    const cols = units[start]!.cols ?? WORK_COLS;
    while (i < to && ['group', 'item', 'total'].includes(units[i]!.kind)) { rows.push(<tr key={i} data-u={i} className={units[i]!.kind === 'item' ? undefined : 'g'}>{units[i]!.node}</tr>); i++; }
    out.push(
      <section key={start} data-u={u.kind === 'title' ? start : undefined}>
        {u.kind === 'title' ? <h3>{u.title}</h3> : null}
        <table>
          <colgroup>{cols.map((c) => <col key={c.head} style={c.width ? { width: c.width } : undefined} />)}</colgroup>
          <thead data-head=""><tr>{cols.map((c) => <th key={c.head}>{c.head}</th>)}</tr></thead>
          <tbody>{rows}</tbody>
        </table>
      </section>,
    );
  }
  return <>{out}</>;
}

export function Paper({ doc }: { doc: CustomerDoc }) {
  const units = useMemo(() => unitsOf(doc), [doc]);
  return <PagedPaper units={units} />;
}

/** Chia các mục thành từng tờ A4 (dùng chung với bảng quyết toán thầu phụ). `units` phải giữ nguyên tham chiếu giữa các lần vẽ (useMemo). */
export function PagedPaper({ units }: { units: Unit[] }) {
  const probe = useRef<HTMLDivElement>(null);
  const [starts, setStarts] = useState<number[]>([0]);
  useLayoutEffect(() => {
    const el = probe.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    if (!box.width) return;
    const tops = units.map((_, i) => el.querySelector(`[data-u="${i}"]`)!.getBoundingClientRect().top - box.top);
    const sized = units.map((u, i): PageUnit => ({ kind: u.kind, h: (tops[i + 1] ?? box.height) - tops[i]! }));
    const next = paginate(sized, (box.width / 186) * PAGE_MM, el.querySelector('[data-head]')?.getBoundingClientRect().height ?? 0);
    setStarts((old) => (old.join() === next.join() ? old : next));
  }, [units]);
  const pages = starts.filter((s) => s < units.length);
  return (
    <div className="qt-paper" data-testid="qt-paper" lang="vi">
      <div className="qt-probe" ref={probe} aria-hidden><Flow units={units} from={0} to={units.length} /></div>
      {pages.map((s, i) => <article key={i} className="qt-page" data-testid="qt-page"><Flow units={units} from={s} to={pages[i + 1] ?? units.length} /></article>)}
    </div>
  );
}

/** Bản in nằm ngoài khung app: lúc in chỉ còn tờ giấy (CSS .qt-print ở index.css) */
export const PrintArea = ({ children }: { children: ReactNode }) => createPortal(<div className="qt-print" aria-hidden>{children}</div>, document.body);
export const PrintCopy = ({ doc }: { doc: CustomerDoc }) => <PrintArea><Paper doc={doc} /></PrintArea>;

export function printDoc(fileName: string) {
  const old = document.title;
  document.title = fileName; // trình duyệt lấy làm tên file PDF
  window.addEventListener('afterprint', () => { document.title = old; }, { once: true });
  window.print();
}
