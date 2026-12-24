// Đọc số tiền bằng chữ (dòng "Bằng chữ" của bảng quyết toán): 48.000.000 → "Bốn mươi tám triệu đồng chẵn".
const D = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];

function three(n: number, full: boolean): string {
  const h = Math.floor(n / 100), t = Math.floor((n % 100) / 10), u = n % 10;
  const out: string[] = [];
  if (h || full) out.push(D[h]!, 'trăm');
  if (t > 1) out.push(D[t]!, 'mươi');
  else if (t === 1) out.push('mười');
  else if (u && (h || full)) out.push('lẻ');
  if (u) out.push(t > 1 && u === 1 ? 'mốt' : t >= 1 && u === 5 ? 'lăm' : D[u]!);
  return out.join(' ');
}

function read(n: number): string {
  // Từ 1 tỷ: đọc phần tỷ rồi đọc tiếp phần còn lại
  if (n >= 1e9) {
    const rest = n % 1e9;
    return `${read(Math.floor(n / 1e9))} tỷ${rest ? ` ${group(rest, true)}` : ''}`;
  }
  return group(n, false);
}
function group(n: number, after: boolean): string {
  const parts: string[] = [];
  let full = after;
  for (const [v, name] of [[1e6, 'triệu'], [1e3, 'nghìn'], [1, '']] as const) {
    const x = Math.floor(n / v) % 1000;
    if (x) { parts.push(`${three(x, full)}${name ? ` ${name}` : ''}`); full = true; } else if (parts.length) full = true;
  }
  return parts.join(' ');
}

export function moneyWords(amount: number): string {
  if (!Number.isFinite(amount)) return 'Không đồng';
  const n = Math.round(Math.abs(amount));
  if (!n) return 'Không đồng';
  const s = `${amount < 0 ? 'âm ' : ''}${read(n)} đồng${n % 1000 === 0 ? ' chẵn' : ''}`;
  return s.charAt(0).toLocaleUpperCase('vi') + s.slice(1);
}
