// Chi tiết trên điện thoại: mỗi dòng một thẻ, bấm mở bảng trượt để sửa.
import { useState } from 'react';
import { Button, Icon } from '@/components/ui/button';
import { MiniList } from '@/components/ui/data';
import { Field, Input, MoneyInput } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { cleanQuantity } from '@/components/ui/sheet-grid';
import { docGroupTotals, docLineAmount, docLinesTotal, roman, type DocLine } from '@/lib/calc';
import { formatMoney } from '@/lib/format';
import { applyHint, qtyText, setDocCell } from './DocGrid';
import { moveLine, stepTarget } from './model';
import type { PriceHint } from './price-seeds';

export function PhoneLines({ lines, onChange, disabled, internal, hints, testId }: { lines: DocLine[]; onChange: (v: DocLine[]) => void; disabled?: boolean; internal: boolean; hints: readonly PriceHint[]; testId: string }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [qty, setQty] = useState<string | null>(null);
  const at = lines.findIndex((l) => l.id === openId);
  const cur = lines[at];
  const patch = (fn: (l: DocLine) => DocLine) => onChange(lines.map((l) => (l.id === openId ? fn(l) : l)));
  const close = () => { setOpenId(null); setQty(null); };
  const totals = docGroupTotals(lines);
  let g = 0;
  const listId = `goi-y-${testId}`;
  return (
    <>
      <MiniList testId={testId} footer={{ label: 'TỔNG CỘNG', value: formatMoney(docLinesTotal(lines)) }}
        items={lines.map((l) => (l.type === 'group'
          ? { key: l.id, title: <span className="text-accent">{roman(++g)}. {l.name || 'Nhóm'}</span>, value: formatMoney(totals.get(l.id) ?? 0), onClick: () => setOpenId(l.id) }
          : { key: l.id, title: l.name || <span className="text-faint">Chưa có tên</span>, sub: `${qtyText(l.qty) || 0} ${l.unit} × ${formatMoney(l.price)}${l.note ? ` · ${l.note}` : ''}`, value: formatMoney(docLineAmount(l)), onClick: () => setOpenId(l.id) }))} />
      <Sheet open={!!cur} onOpenChange={(o) => { if (!o) close(); }} title={cur?.type === 'group' ? 'Sửa nhóm' : 'Sửa dòng'}
        footer={cur && !disabled ? (
          <>
            <Button variant="ghost-danger" onClick={() => { onChange(lines.filter((l) => l.id !== cur.id)); close(); }}><Icon name="delete" />Xóa</Button>
            <Button aria-label="Dời lên" disabled={at === 0} onClick={() => onChange(moveLine(lines, at, stepTarget(lines, at, -1)))}><Icon name="arrow_upward" /></Button>
            <Button aria-label="Dời xuống" disabled={at === lines.length - 1} onClick={() => onChange(moveLine(lines, at, stepTarget(lines, at, 1)))}><Icon name="arrow_downward" /></Button>
            <Button variant="primary" className="flex-1" onClick={close}>Xong</Button>
          </>
        ) : undefined}>
        {cur ? (
          <fieldset disabled={disabled} className="grid min-w-0 gap-3">
            <Field label={cur.type === 'group' ? 'Tên nhóm' : 'Nội dung'}>
              <Input list={listId} aria-label="Nội dung" value={cur.name} onChange={(e) => {
                const v = e.target.value, h = hints.find((x) => x.name === v);
                patch((l) => (h && l.type === 'item' && !l.price ? applyHint(l, h) : { ...l, name: v }));
              }} />
            </Field>
            <datalist id={listId}>{hints.map((h) => <option key={h.name} value={h.name}>{`${formatMoney(h.price)} / ${h.unit}`}</option>)}</datalist>
            {cur.type === 'item' ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Đơn vị"><Input aria-label="Đơn vị" value={cur.unit} onChange={(e) => patch((l) => setDocCell(l, 'unit', e.target.value))} /></Field>
                  <Field label="Khối lượng"><Input aria-label="Khối lượng" inputMode="decimal" className="num text-right" value={qty ?? qtyText(cur.qty)} onBlur={() => setQty(null)}
                    onChange={(e) => { const v = cleanQuantity(e.target.value); setQty(v); patch((l) => setDocCell(l, 'qty', v)); }} /></Field>
                </div>
                <Field label="Đơn giá"><MoneyInput aria-label="Đơn giá" value={cur.price} onChange={(v) => patch((l) => ({ ...l, price: v, edited: true }))} /></Field>
                <Field label="Ghi chú"><Input aria-label="Ghi chú" value={cur.note} onChange={(e) => patch((l) => ({ ...l, note: e.target.value }))} /></Field>
                <div className="flex justify-between text-[13px]"><span className="text-muted">Thành tiền</span><b className="num">{formatMoney(docLineAmount(cur))}</b></div>
                {internal ? <div className="flex justify-between rounded-lg bg-warn-soft px-3 py-2 text-[13px]"><span>Giá gốc (nội bộ)</span><b className="num">{cur.base === null ? 'chưa có' : formatMoney(cur.base)}</b></div> : null}
              </>
            ) : null}
          </fieldset>
        ) : null}
      </Sheet>
    </>
  );
}
