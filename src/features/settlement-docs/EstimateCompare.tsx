// ĐỐI CHIẾU DỰ TOÁN: mọi dòng điền sẵn "làm đúng dự toán"; chỉ sửa dòng làm khác hoặc không làm → app tự ghi phát sinh tăng / giảm.
import { useState } from 'react';
import { Button, Icon } from '@/components/ui/button';
import { MiniList, signedMoney } from '@/components/ui/data';
import { Checkbox, Field, Input, MoneyInput } from '@/components/ui/input';
import { Card, CardHeader } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/sheet';
import { cleanMoney, cleanQuantity } from '@/components/ui/sheet-grid';
import { compareDiff, compareTotals, docLineAmount, scopeOf, setActual, setSkipped, type CompareLine } from '@/lib/calc';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { qtyText } from './DocGrid';

const toQty = (raw: string) => Number(cleanQuantity(raw).replace(',', '.')) || 0;
const tone = (n: number) => (n > 0 ? 'text-good' : n < 0 ? 'text-bad' : 'text-faint');

export function EstimateCompare({ lines, onChange, disabled, phone, onReload }: { lines: CompareLine[]; onChange: (v: CompareLine[]) => void; disabled: boolean; phone: boolean; onReload?: () => void }) {
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [unlocked, setUnlocked] = useState<ReadonlySet<string>>(new Set());
  const [openId, setOpenId] = useState<string | null>(null);
  const [buf, setBuf] = useState<{ id: string; text: string } | null>(null);
  const scopes = scopeOf(lines), t = compareTotals(lines);
  // Mã nhóm của từng dòng
  const groupOf = new Map<string, string>();
  let gid = '';
  for (const l of lines) { if (l.type === 'group') gid = l.id; groupOf.set(l.id, gid); }
  const isLocked = (l: CompareLine) => disabled || (scopes.get(l.id) === 'fixed' && !unlocked.has(groupOf.get(l.id)!));
  const shown = !onlyDiff ? lines : lines.filter((l) => (l.type === 'item' ? l.status !== 'same' : lines.some((x) => x.type === 'item' && x.status !== 'same' && groupOf.get(x.id) === l.id)));
  const patch = (id: string, fn: (l: CompareLine) => CompareLine) => onChange(lines.map((l) => (l.id === id ? fn(l) : l)));
  const cur = lines.find((l) => l.id === openId);
  const unlock = (id: string) => setUnlocked((s) => new Set([...s, id]));
  const fixedTag = (l: CompareLine) => (scopes.get(l.id) === 'fixed' ? (
    <span className="ml-2 inline-flex items-center gap-1 text-[12px] font-normal text-muted"><Icon name={isLocked(l) ? 'lock' : 'lock_open'} className="!text-[15px]" />Khoán gọn
      {isLocked(l) && !disabled ? <button type="button" className="text-accent" onClick={() => unlock(l.id)}>Mở để sửa</button> : null}</span>
  ) : null);
  const qtyInput = (l: CompareLine, cls: string) => (
    <input aria-label={`Khối lượng thật: ${l.name}`} inputMode="decimal" disabled={isLocked(l) || l.status === 'skipped'} className={cls} value={buf?.id === l.id ? buf.text : qtyText(l.actualQty)}
      onBlur={() => setBuf(null)} onChange={(e) => { const text = cleanQuantity(e.target.value); setBuf({ id: l.id, text }); patch(l.id, (x) => setActual(x, { qty: toQty(text) })); }} />
  );
  const cell = 'num block h-[34px] w-full min-w-0 bg-transparent px-2 text-right text-[13px] text-fg outline-none focus:outline-2 focus:outline-accent disabled:text-muted';

  return (
    <Card>
      <CardHeader title="Đối chiếu dự toán" sub={t.changed ? `${t.changed} dòng khác dự toán` : 'đang tính làm đúng dự toán'}
        actions={<span className="flex flex-wrap items-center gap-3"><Checkbox checked={onlyDiff} onChange={setOnlyDiff} label="Chỉ dòng khác" />{onReload && !disabled ? <Button size="sm" onClick={onReload}><Icon name="sync" />Nạp lại dự toán</Button> : null}</span>} />
      <div className={cn('grid min-w-0 gap-3', phone ? 'p-2' : 'p-3')} data-testid="est-compare">
        {phone ? (
          <MiniList items={shown.map((l) => (l.type === 'group'
            ? { key: l.id, title: <span className="text-accent">{l.name}{fixedTag(l)}</span> }
            : { key: l.id, title: l.name, sub: l.status === 'skipped' ? 'Không làm' : l.status === 'changed' ? `Thật ${qtyText(l.actualQty) || 0} × ${formatMoney(l.actualPrice)}` : `${qtyText(l.qty)} ${l.unit} × ${formatMoney(l.price)}`,
              value: l.status === 'same' ? 'Đúng' : signedMoney(compareDiff(l)), onClick: isLocked(l) ? undefined : () => setOpenId(l.id) }))} />
        ) : (
          <div className="tbl max-h-[60vh] rounded-lg border border-line">
            <table className="!w-full table-fixed" style={{ minWidth: 860 }}>
              <colgroup><col /><col style={{ width: 56 }} /><col style={{ width: 82 }} /><col style={{ width: 104 }} /><col style={{ width: 90 }} /><col style={{ width: 112 }} /><col style={{ width: 118 }} /><col style={{ width: 84 }} /></colgroup>
              <thead><tr><th>Dự toán</th><th>ĐVT</th><th className="!text-right">Khối lượng</th><th className="!text-right">Đơn giá</th><th className="!text-right">KL thật</th><th className="!text-right">Giá thật</th><th className="!text-right">Chênh lệch</th><th className="!text-center">Không làm</th></tr></thead>
              <tbody>
                {shown.map((l) => (l.type === 'group' ? <tr key={l.id} className="[&>td]:bg-surface-2"><td colSpan={8} className="wrap font-bold">{l.name}{fixedTag(l)}</td></tr> : (
                  <tr key={l.id} data-est={l.name} className={l.status === 'same' ? undefined : '[&>td]:bg-warn-soft'}>
                    <td className="wrap">{l.name}</td><td>{l.unit}</td><td className="num text-right">{qtyText(l.qty)}</td><td className="num text-right">{formatMoney(l.price)}</td>
                    <td className="!p-0">{qtyInput(l, cell)}</td>
                    <td className="!p-0"><input aria-label={`Giá thật: ${l.name}`} inputMode="numeric" disabled={isLocked(l) || l.status === 'skipped'} className={cell} value={l.actualPrice ? formatMoney(l.actualPrice) : ''} onChange={(e) => patch(l.id, (x) => setActual(x, { price: cleanMoney(e.target.value) }))} /></td>
                    <td className={cn('num text-right', tone(compareDiff(l)))}>{l.status === 'same' ? '—' : signedMoney(compareDiff(l))}</td>
                    <td className="text-center"><input type="checkbox" aria-label={`Không làm: ${l.name}`} disabled={isLocked(l)} checked={l.status === 'skipped'} onChange={(e) => patch(l.id, (x) => setSkipped(x, e.target.checked))} /></td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        )}
        {onlyDiff && !shown.length ? <span className="text-[13px] text-muted">Chưa có dòng nào khác dự toán.</span> : null}
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
          <span>Tăng <b className="num text-good" data-testid="est-up">{formatMoney(t.up)}</b></span><span>Giảm <b className="num text-bad" data-testid="est-down">{formatMoney(t.down)}</b></span>
          <span>Chênh so với dự toán <b className="num" data-testid="est-net">{signedMoney(t.net)}</b></span>
        </div>
      </div>
      <Sheet open={!!cur} onOpenChange={(o) => { if (!o) { setOpenId(null); setBuf(null); } }} title="Đối chiếu dòng dự toán" footer={<Button variant="primary" className="flex-1" onClick={() => { setOpenId(null); setBuf(null); }}>Xong</Button>}>
        {cur ? (
          <div className="grid gap-3">
            <b>{cur.name}</b>
            <span className="num text-[13px] text-muted">Dự toán {qtyText(cur.qty)} {cur.unit} × {formatMoney(cur.price)} = {formatMoney(docLineAmount(cur))}</span>
            <Checkbox checked={cur.status === 'skipped'} onChange={(v) => patch(cur.id, (x) => setSkipped(x, v))} label="Không làm / chủ nhà tự mua" />
            {cur.status === 'skipped' ? null : (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Khối lượng thật"><Input aria-label="Khối lượng thật" inputMode="decimal" className="num text-right" value={buf?.id === cur.id ? buf.text : qtyText(cur.actualQty)} onBlur={() => setBuf(null)}
                  onChange={(e) => { const text = cleanQuantity(e.target.value); setBuf({ id: cur.id, text }); patch(cur.id, (x) => setActual(x, { qty: toQty(text) })); }} /></Field>
                <Field label="Giá thật"><MoneyInput aria-label="Giá thật" value={cur.actualPrice} onChange={(price) => patch(cur.id, (x) => setActual(x, { price }))} /></Field>
              </div>
            )}
            <div className="flex justify-between text-[13px]"><span className="text-muted">Chênh lệch</span><b className={cn('num', tone(compareDiff(cur)))}>{signedMoney(compareDiff(cur))}</b></div>
          </div>
        ) : null}
      </Sheet>
    </Card>
  );
}
