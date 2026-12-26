// Thêm phát sinh từ chi phí thật: chọn tuần công, hóa đơn mua giúp, thầu phụ. App không biết khoản nào là phát sinh nên người dùng tích chọn.
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { SearchBox, Segmented } from '@/components/ui/data';
import { Checkbox } from '@/components/ui/input';
import { EmptyState, Note } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/sheet';
import { DOC_DEFAULTS, DOC_GROUP, docLinesTotal, expenseGroup, expenseLine, laborLines, lumpLine, projectSubcontractCosts, weekRangeLabel, type DocLine, type DocNames, type DocPrices } from '@/lib/calc';
import { formatDate, formatMoney } from '@/lib/format';
import type { ReportData } from '@/features/reports/api';
import { matchesSearch } from '@/features/reports/shared';

export type PickTab = 'labor' | 'material' | 'sub';
const TITLE: Record<PickTab, string> = { labor: 'Nhân công', material: 'Vật tư mua giúp', sub: 'Thầu phụ' };

export function CostPicker({ tab, setTab, data, projectId, names, prices, used, onAdd }: {
  tab: PickTab | null; setTab: (t: PickTab | null) => void; data: ReportData; projectId: string; names: DocNames; prices: DocPrices;
  /** Nguồn đã có trong bảng → không cho thêm trùng */
  used: ReadonlySet<string>; onAdd: (group: string, items: DocLine[]) => void;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    if (tab === 'labor') {
      const allWeeks = used.has('labor:tho') || used.has('labor:phu'); // bảng sửa chữa đã gồm mọi tuần
      const usedWeeks = new Set([...used].flatMap((k) => k.split('@')[1]?.split(',') ?? []));
      return data.timesheetWeeks.filter((w) => w.project_id === projectId).sort((a, b) => b.week_start.localeCompare(a.week_start)).map((w) => {
        const r = laborLines(data.timesheetLines.filter((l) => l.week_id === w.id), prices, names).lines;
        return { id: w.id, title: `Tuần ${weekRangeLabel(w.week_start)}`, sub: r.map((l) => `${l.name.replace('Nhân công ', '')} ${String(l.qty).replace('.', ',')} công`).join(' · '), amount: docLinesTotal(r), taken: allWeeks || usedWeeks.has(w.id) };
      });
    }
    if (tab === 'material') {
      return data.expenses.filter((e) => e.project_id === projectId && e.amount > 0).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).map((e) => ({
        id: e.id, title: e.description || names.expenseType(e.expense_type_id), sub: [formatDate(e.date), names.expenseType(e.expense_type_id), e.supplier_id ? data.supplierName.get(e.supplier_id) : ''].filter(Boolean).join(' · '), amount: e.amount, taken: used.has(`expense:${e.id}`) || used.has(`type:${e.expense_type_id ?? ''}`),
      }));
    }
    if (tab === 'sub') return projectSubcontractCosts(projectId, data).map((s) => ({ id: s.subcontractorId, title: names.subcontractor(s.subcontractorId), sub: `giá trả thầu phụ, tính khách × ${String(DOC_DEFAULTS.subcontractFactor).replace('.', ',')}`, amount: s.amount, taken: used.has(`sub:${s.subcontractorId}`) }));
    return [];
  }, [tab, data, projectId, names, prices, used]);
  const shown = rows.filter((r) => matchesSearch(q, r.title, r.sub));
  const close = () => { setTab(null); setPicked(new Set()); setQ(''); };
  const change = (t: PickTab) => { setTab(t); setPicked(new Set()); setQ(''); };
  const add = () => {
    if (tab === 'labor') {
      const ids = [...picked].sort();
      onAdd(DOC_GROUP.labor, laborLines(data.timesheetLines.filter((l) => picked.has(l.week_id)), prices, names, `@${ids.join(',')}`).lines);
    } else if (tab === 'material') {
      for (const g of [DOC_GROUP.material, DOC_GROUP.sub]) {
        const xs = data.expenses.filter((e) => picked.has(e.id) && expenseGroup(names.expenseType(e.expense_type_id)) === g);
        if (xs.length) onAdd(g, xs.map((e) => expenseLine(e, names.expenseType(e.expense_type_id))));
      }
    }
    else onAdd(DOC_GROUP.sub, rows.filter((r) => picked.has(r.id)).map((r) => lumpLine(r.title, r.amount, DOC_DEFAULTS.subcontractFactor, `sub:${r.id}`)));
    close();
  };
  return (
    <Sheet open={!!tab} onOpenChange={(o) => { if (!o) close(); }} title="Thêm từ chi phí công trình" wide
      footer={<><Button variant="primary" className="flex-1" disabled={!picked.size} data-testid="pick-add" onClick={add}>Thêm {picked.size || ''} mục đã chọn</Button><Button onClick={close}>Hủy</Button></>}>
      {tab ? <Segmented value={tab} onChange={change} options={(['labor', 'material', 'sub'] as const).map((k) => ({ value: k, label: TITLE[k] }))} /> : null}
      <SearchBox value={q} onChange={setQ} />
      {tab === 'labor' ? <Note>Công của các tuần đã chọn được cộng lại thành 1 dòng thợ và 1 dòng phụ. Tuần có cả việc trong hợp đồng thì sửa lại số công sau khi thêm.</Note> : null}
      {shown.length === 0 ? <EmptyState title="Không có khoản nào" /> : (
        <div className="overflow-hidden rounded-lg border border-line-soft">
          {shown.map((r) => (
            <div key={r.id} className="flex items-center gap-3 border-b border-line-soft px-3 py-2 last:border-b-0">
              <div className="min-w-0 flex-1">
                <Checkbox checked={r.taken || picked.has(r.id)} disabled={r.taken} onChange={(v) => setPicked((s) => { const n = new Set(s); if (v) n.add(r.id); else n.delete(r.id); return n; })}
                  label={<><span className="line-clamp-2">{r.title}</span><small className="block font-normal text-muted">{r.sub}{r.taken ? ' · đã có trong bảng' : ''}</small></>} />
              </div>
              <b className="num shrink-0 text-[13px]">{formatMoney(r.amount)}</b>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  );
}
