// Đọc bảng dự toán chép từ Excel (cột STT · tên · ĐV · khối lượng · đơn giá · thành tiền · ghi chú, thiếu cột nào cũng được).
// Không import gì ở đầu file để script nhập dữ liệu chạy thẳng bằng node dùng chung.
export type ParsedLine = { type: 'group' | 'item'; name: string; unit: string; qty: number; price: number; note: string; scope?: 'fixed' | 'actual' };
type Cell = string | number | null | undefined;

/** Chữ copy từ Excel → ma trận ô; ô có xuống dòng nằm trong dấu " */
export function parseClipboard(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const src = text.replace(/\r\n?/g, '\n');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === '\t') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/** Các cách hiểu 1 ô số: "82.305" là 82,305 hoặc 82305. Không phải số → []. */
export function numberOptions(v: Cell): number[] {
  if (typeof v === 'number') return Number.isFinite(v) ? [v] : [];
  const s = String(v ?? '').replace(/[\s\u00a0₫]|đ$|VNĐ|VND/gi, '');
  if (!/^-?\d[\d.,]*$/.test(s)) return [];
  const seps = s.match(/[.,]/g) ?? [];
  const plain = Number(s.replace(/[.,]/g, ''));
  if (!seps.length) return [plain];
  const last = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
  const decimal = Number(`${s.slice(0, last).replace(/[.,]/g, '')}.${s.slice(last + 1)}`);
  if (new Set(seps).size === 2) return [decimal];
  const grouped = /^-?\d{1,3}([.,]\d{3})+$/.test(s);
  if (seps.length > 1) return grouped ? [plain] : [];
  return grouped ? [plain, decimal] : [decimal];
}

const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.002);
/** Các ô số của 1 dòng → khối lượng + đơn giá, dựa vào khối lượng × đơn giá = thành tiền (ô cuối) để hiểu đúng dấu chấm phẩy */
export function readNumbers(cells: number[][]): { qty: number; price: number } {
  if (!cells.length) return { qty: 0, price: 0 };
  const big = (o: number[]) => o[0]!, small = (o: number[]) => o[o.length - 1]!;
  if (cells.length === 1) return { qty: small(cells[0]!), price: 0 };
  if (cells.length === 2) return { qty: small(cells[0]!), price: big(cells[1]!) };
  const amount = big(cells[cells.length - 1]!);
  for (const qty of [...cells[0]!].reverse()) for (const o of cells.slice(1, -1)) for (const price of o) if (near(qty * price, amount)) return { qty, price };
  // Mẫu tách VẬT TƯ | NHÂN CÔNG: đơn giá gộp = thành tiền / khối lượng
  const qty = small(cells[0]!);
  return { qty, price: qty ? Math.round(amount / qty) : amount };
}

const STT = /^(\d{1,3}|[IVX]{1,5}|[A-Z]|\*)\s*[.\-):]*$/;
const TOTAL = /^(tổng|cộng|giá trị phần thô|gía trị|bằng chữ|thành tiền|giá trị .*làm tròn)/i;
const HEAD = /^(stt|tt|đvt?|đơn vị|đơn giá|kl|khối lượng|số lượng|thành tiền|ghi chú|vật tư|nc|nhân công)$/i;
const upper = (s: string) => s === s.toLocaleUpperCase('vi') && /\p{L}/u.test(s);
/** Nhóm khoán gọn: phần thô tính theo m² sàn */
const FIXED = /phần thô|diện tích/i;
const clean = (v: Cell) => String(v ?? '').replace(/\s+/g, ' ').trim();

export function parseEstimateRows(rows: readonly (readonly Cell[])[]): ParsedLine[] {
  const out: ParsedLine[] = [];
  /** Dòng có đơn giá mà ô thành tiền trống · dòng có đủ thành tiền */
  const noAmount = new Set<ParsedLine>();
  let withAmount = 0;
  for (const raw of rows) {
    const cells = raw.filter((c) => clean(c) !== '');
    if (!cells.length || cells.filter((c) => HEAD.test(clean(c))).length >= 2) continue;
    let stt = '';
    const first = clean(cells[0]);
    if (cells.length > 1 && STT.test(first) && numberOptions(cells[1]).length === 0) { stt = first; cells.shift(); }
    const name = clean(cells[0]);
    if (!/\p{L}/u.test(name)) continue;
    const rest = cells.slice(1);
    // Bảng nội thất: Dài | Rộng | Cao | ĐV | KL | đơn giá… → bỏ các cột kích thước đứng trước ĐV
    const unitAt = rest.findIndex((c, i) => i > 0 && !numberOptions(c).length && clean(c).length <= 6 && numberOptions(rest[i + 1]).length > 0);
    if (unitAt > 0 && rest.slice(0, unitAt).every((c) => numberOptions(c).length > 0)) rest.splice(0, unitAt);
    const at = rest.findIndex((c) => numberOptions(c).length > 0);
    const nums: number[][] = [];
    if (at >= 0) for (const c of rest.slice(at)) { const o = numberOptions(c); if (!o.length) break; nums.push(o); }
    const texts = rest.filter((c) => !numberOptions(c).length).map(clean);
    const unit = at === 1 || (at < 0 && texts[0] && texts[0].length <= 5) ? texts.shift() ?? '' : '';
    if (TOTAL.test(name)) {
      // "TỔNG CỘNG | 251,1 | 4.100.000 | 1.029.510.000": các dòng m² phía trên không ghi đơn giá thì lấy đơn giá này
      if (nums.length >= 3) {
        const { price } = readNumbers(nums);
        for (let i = out.length - 1; i >= 0 && out[i]!.type === 'item' && !out[i]!.price; i--) out[i]!.price = price;
      }
      continue;
    }
    const roman = /^[IVXA-Z]/.test(stt);
    if (!unit && (roman || (nums.length <= 1 && !stt && upper(name)))) {
      out.push({ type: 'group', name: name.replace(/^([IVX]+|[A-Z])\s*[.\-:)]+\s*/, ''), unit: '', qty: 0, price: 0, note: '' });
      continue;
    }
    if (!nums.length) continue; // dòng diễn giải công việc, quy cách vật tư
    // Không ĐVT, chỉ 1 số = ghi thẳng thành tiền
    const { qty, price } = !unit && nums.length === 1 ? { qty: 1, price: nums[0]![0]! } : readNumbers(nums);
    const line: ParsedLine = { type: 'item', name, unit: unit || (qty === 1 ? 'TB' : ''), qty, price, note: texts.join('; ') };
    if (nums.length >= 3) withAmount++;
    else if (nums.length === 2 && price) noAmount.add(line);
    out.push(line);
  }
  // Cả bảng có cột thành tiền mà dòng này bỏ trống = chỉ báo giá, không tính tiền (miễn phí xin phép, kệ bếp chủ nhà tự làm…)
  if (withAmount > 2) for (const l of noAmount) { l.note = [`Không tính tiền (đơn giá ${l.price.toLocaleString('vi-VN')})`, l.note].filter(Boolean).join('; '); l.price = 0; }
  const kept = out.filter((l, i) => l.type === 'item' || out[i + 1]?.type === 'item');
  for (const l of kept) if (l.type === 'group') l.scope = FIXED.test(l.name) ? 'fixed' : 'actual';
  return kept;
}
export const parseEstimateText = (text: string): ParsedLine[] => parseEstimateRows(parseClipboard(text));

const totalOf = (lines: readonly ParsedLine[]) => lines.reduce((s, l) => s + (l.type === 'item' ? l.qty * l.price : 0), 0);
/** Dòng AI đọc từ PDF / ảnh → dòng dự toán */
export function linesFromScan(rows: readonly { group: boolean; name: string; unit: string; quantity: number; unit_price: number }[]): ParsedLine[] {
  return rows.filter((r, i) => !r.group || rows[i + 1]?.group === false)
    .map((r) => ({ type: r.group ? 'group' : 'item', name: r.name, unit: r.unit, qty: r.quantity, price: r.unit_price, note: '', ...(r.group ? { scope: FIXED.test(r.name) ? 'fixed' as const : 'actual' as const } : {}) }));
}
/** File Excel dự toán → dòng của trang tính có tổng gần giá trị hợp đồng nhất (chưa biết giá trị thì trang nhiều tiền nhất) */
export async function linesFromWorkbook(buf: ArrayBuffer, value: number): Promise<ParsedLine[]> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const plain = (v: unknown): Cell => {
    if (v === null || v === undefined || typeof v === 'number' || typeof v === 'string') return v as Cell;
    if (typeof v !== 'object') return String(v);
    const o = v as { result?: unknown; richText?: { text: string }[]; text?: unknown; error?: unknown };
    if (o.richText) return o.richText.map((t) => t.text).join('');
    return 'result' in o ? plain(o.result) : 'text' in o ? plain(o.text) : null;
  };
  const sheets = wb.worksheets.filter((w) => w.state === 'visible').map((ws) => {
    const rows: Cell[][] = [];
    ws.eachRow((r) => { const cells: Cell[] = []; r.eachCell((c) => { if (!c.isMerged || c.master === c) cells.push(plain(c.value)); }); rows.push(cells); });
    const lines = parseEstimateRows(rows);
    return { lines, total: totalOf(lines) };
  }).filter((s) => s.total > 0);
  sheets.sort((a, b) => (value ? Math.abs(a.total - value) - Math.abs(b.total - value) : b.total - a.total));
  return sheets[0]?.lines ?? [];
}
