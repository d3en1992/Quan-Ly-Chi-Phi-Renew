// Đọc bảng dự toán chép từ Excel (cột STT · tên · ĐV · khối lượng · đơn giá · thành tiền · ghi chú, thiếu cột nào cũng được).
// Hàm thuần, không import gì để script nhập dữ liệu chạy thẳng bằng node dùng chung.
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
const clean = (v: Cell) => String(v ?? '').replace(/\s+/g, ' ').trim();

export function parseEstimateRows(rows: readonly (readonly Cell[])[]): ParsedLine[] {
  const out: ParsedLine[] = [];
  for (const raw of rows) {
    const cells = raw.filter((c) => clean(c) !== '');
    if (!cells.length || cells.filter((c) => HEAD.test(clean(c))).length >= 2) continue;
    let stt = '';
    const first = clean(cells[0]);
    if (cells.length > 1 && STT.test(first) && numberOptions(cells[1]).length === 0) { stt = first; cells.shift(); }
    const name = clean(cells[0]);
    if (!/\p{L}/u.test(name)) continue;
    const rest = cells.slice(1);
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
    if (!unit && nums.length <= 1 && (roman || (!stt && upper(name)))) {
      out.push({ type: 'group', name: name.replace(/^([IVX]+|[A-Z])\s*[.\-:)]+\s*/, ''), unit: '', qty: 0, price: 0, note: '' });
      continue;
    }
    if (!nums.length) continue; // dòng diễn giải công việc, quy cách vật tư
    // Không ĐVT, chỉ 1 số = ghi thẳng thành tiền
    const { qty, price } = !unit && nums.length === 1 ? { qty: 1, price: nums[0]![0]! } : readNumbers(nums);
    out.push({ type: 'item', name, unit: unit || (qty === 1 ? 'TB' : ''), qty, price, note: texts.join('; ') });
  }
  const kept = out.filter((l, i) => l.type === 'item' || out[i + 1]?.type === 'item');
  for (const l of kept) if (l.type === 'group') l.scope = /phần thô|diện tích/i.test(l.name) ? 'fixed' : 'actual';
  return kept;
}
export const parseEstimateText = (text: string): ParsedLine[] => parseEstimateRows(parseClipboard(text));
