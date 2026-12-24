// Bảng DỰ TOÁN của 1 công trình (mở từ Hợp đồng chính): dán thẳng từ file Excel, sửa như bảng tính,
// chọn nhóm nào khoán gọn / quyết toán theo thực tế. Lúc quyết toán app chụp bảng này để đối chiếu.
import { useState } from 'react';
import { useLayoutMode } from '@/app/useLayoutMode';
import { Button, Icon } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm';
import { Segmented } from '@/components/ui/data';
import { Field, Input } from '@/components/ui/input';
import { Note } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { docGroup, docGroupTotals, docItem, estimateTotal, type DocLine, type EstimateLine } from '@/lib/calc';
import { formatMoney } from '@/lib/format';
import { DocGrid } from '@/features/settlement-docs/DocGrid';
import { PhoneLines } from '@/features/settlement-docs/PhoneLines';
import { parseEstimateText } from './estimate-parse';
import { fromParsed, useDeleteEstimate, useSaveEstimate, type Estimate } from './estimates';

type Row = DocLine & EstimateLine;
const toRow = (l: EstimateLine): Row => ({ ...docItem(), ...l });
/** Lệch tới 100.000đ coi như làm tròn (hợp đồng hay làm tròn tổng dự toán) */
const ROUND_GAP = 100_000;

export function EstimateSheet({ projectId, projectName, contractValue, estimate, editable, onClose }: {
  projectId: string; projectName: string; contractValue: number; estimate: Estimate | null; editable: boolean; onClose: () => void;
}) {
  const phone = useLayoutMode() === 'phone';
  const toast = useToast();
  const save = useSaveEstimate(), del = useDeleteEstimate();
  // Giữ bản lúc mở: máy khác sửa giữa chừng thì lúc lưu được báo, không ghi đè
  const [old] = useState(estimate);
  const [rows, setRows] = useState<Row[]>(() => (estimate?.lines ?? []).map(toRow));
  const [note, setNote] = useState(estimate?.note ?? '');
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const [asking, setAsking] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const change = (v: DocLine[]) => { setRows(v as Row[]); setDirty(true); };
  const total = estimateTotal(rows), gap = total - contractValue;
  const groups = rows.filter((r) => r.type === 'group'), sums = docGroupTotals(rows);
  const parsed = text ? parseEstimateText(text) : [];
  const found = parsed.filter((l) => l.type === 'item').length;

  const usePaste = () => {
    change([...rows.filter((r) => r.name.trim() || r.qty || r.price), ...fromParsed(parsed).map(toRow)]);
    setText(''); setPasting(false);
    toast(`Đã thêm ${found} dòng dự toán`);
  };
  const submit = () => save.mutate({ projectId, lines: rows, note, old }, {
    onSuccess: () => { toast(`Đã lưu dự toán · ${projectName}`); onClose(); }, onError: (e) => toast(`Chưa lưu được: ${e.message}`, 'error'),
  });
  const grid = { lines: rows as DocLine[], onChange: change, disabled: !editable, hints: [], internal: false, testId: 'est-grid' };
  const close = () => (dirty ? setLeaving(true) : onClose());

  return (
    <Sheet open onOpenChange={(o) => { if (!o) close(); }} title={`Dự toán · ${projectName}`} wide="xl"
      footer={editable ? (
        <>
          {old ? <Button variant="ghost-danger" onClick={() => setAsking(true)}><Icon name="delete" />Xóa</Button> : null}
          <Button variant="primary" className="flex-1" data-testid="est-save" disabled={save.isPending} onClick={submit}><Icon name="save" />{save.isPending ? 'Đang lưu…' : 'Lưu dự toán'}</Button>
        </>
      ) : undefined}>
      <div className="grid gap-1 rounded-lg border border-line-soft p-3 text-[13px]">
        <div className="flex justify-between"><span className="text-muted">Tổng dự toán</span><b className="num" data-testid="est-total">{formatMoney(total)}</b></div>
        <div className="flex justify-between"><span className="text-muted">Giá trị hợp đồng</span><b className="num">{formatMoney(contractValue)}</b></div>
      </div>
      {rows.length && Math.abs(gap) > ROUND_GAP ? <Note icon="warning">Dự toán {gap > 0 ? 'cao' : 'thấp'} hơn hợp đồng {formatMoney(Math.abs(gap))}. Kiểm lại dòng thiếu hoặc giá trị hợp đồng. Vẫn lưu được.</Note> : null}
      {editable ? (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" data-testid="est-paste" onClick={() => setPasting((v) => !v)}><Icon name="content_paste" />Dán từ Excel</Button>
          <Button size="sm" onClick={() => change([...rows, docGroup(''), docItem()])}><Icon name="playlist_add" />Thêm nhóm</Button>
          <Button size="sm" onClick={() => change([...rows, docItem()])}><Icon name="add" />Thêm dòng</Button>
        </div>
      ) : null}
      {pasting ? (
        <div className="grid gap-2 rounded-lg border border-line p-3">
          <span className="text-[12.5px] text-muted">Mở file dự toán, bôi đen từ dòng nhóm đầu tiên tới dòng TỔNG CỘNG (gồm cột STT, tên, ĐV, KL, đơn giá, thành tiền), Ctrl+C rồi dán vào ô dưới.</span>
          <textarea aria-label="Dán dự toán" rows={6} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-lg border border-line bg-surface p-2 text-[12.5px] text-fg" />
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" size="sm" disabled={!found} onClick={usePaste}>Đưa vào bảng</Button>
            {text ? <span className="text-[12.5px] text-muted">{found ? <>Đọc được {found} dòng, tổng <b className="num">{formatMoney(estimateTotal(fromParsed(parsed)))}</b></> : 'Chưa đọc được dòng nào có khối lượng hoặc đơn giá.'}</span> : null}
          </div>
        </div>
      ) : null}
      {rows.length ? (phone ? <PhoneLines {...grid} /> : <DocGrid {...grid} onSave={submit} />) : <Note>Chưa có dự toán. Dán từ file Excel, hoặc thêm từng dòng.</Note>}
      {groups.length ? (
        <div className="grid gap-2">
          <b className="text-[13px]">Lúc quyết toán, từng nhóm tính thế nào?</b>
          <div className="overflow-hidden rounded-lg border border-line-soft">
            {groups.map((g) => (
              <div key={g.id} className="flex flex-wrap items-center gap-2 border-b border-line-soft px-3 py-2 last:border-b-0">
                <span className="min-w-0 flex-1 text-[13px]">{g.name || 'Nhóm chưa có tên'} <span className="num text-muted">{formatMoney(sums.get(g.id) ?? 0)}</span></span>
                <Segmented value={g.scope ?? 'actual'} onChange={(scope) => { if (editable) change(rows.map((r) => (r.id === g.id ? { ...r, scope } : r))); }}
                  options={[{ value: 'fixed', label: 'Khoán gọn' }, { value: 'actual', label: 'Theo thực tế' }]} />
              </div>
            ))}
          </div>
        </div>
      ) : null}
      <Field label="Ghi chú"><Input aria-label="Ghi chú dự toán" disabled={!editable} value={note} onChange={(e) => { setNote(e.target.value); setDirty(true); }} /></Field>
      {old?.source_file ? <small className="text-muted">Nguồn: {old.source_file}</small> : null}
      <Note>Dự toán không làm đổi doanh thu hay lợi nhuận. Giá trị hợp đồng vẫn lấy ở ô Giá trị HĐ.</Note>
      <ConfirmDialog open={asking} onOpenChange={setAsking} title="Xóa dự toán?" danger busy={del.isPending} confirmLabel="Xóa" message={<>Dự toán của {projectName} vào Thùng rác. Bảng quyết toán đã lập vẫn giữ số cũ.</>}
        onConfirm={() => { if (old) del.mutate(old.id, { onSuccess: () => { toast('Đã xóa dự toán'); onClose(); }, onError: (e) => { setAsking(false); toast(e.message, 'error'); } }); }} />
      <ConfirmDialog open={leaving} onOpenChange={setLeaving} title="Bỏ phần đang sửa?" danger confirmLabel="Bỏ" message="Dự toán đã sửa nhưng chưa lưu." onConfirm={onClose} />
    </Sheet>
  );
}
