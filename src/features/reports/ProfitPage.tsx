// Tab LỢI NHUẬN (chỉ xem). Số liệu = `profitReport` trong src/lib/calc (đã so 0 đồng với app cũ).
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLayoutMode } from '@/app/useLayoutMode';
import { PhoneFilters, PhoneKpis, FilterBar, FilterSelect, KpiStrip, MobileCard, MobileRow, Money, SearchBox, signedMoney } from '@/components/ui/data';
import { MobileList } from '@/components/ui/phone';
import { Card, EmptyState, KeyHelp, PageHeader, Pill } from '@/components/ui/misc';
import { percentOf, profitReport, sumProfitRows, type ProfitRow } from '@/lib/calc';
import { formatMoney, formatShortMoney } from '@/lib/format';
import type { ReportData } from './api';
import { KIND_LABEL, matchesSearch, ReportBody, STATUS_LABEL, useReport } from './shared';

function modeBadge(r: ProfitRow) {
  if (r.mode === 'ey') {
    return (
      <span title={`Năm hạch toán ${r.ey.year}: chiếm ${Math.round(r.ey.share * 100)}% tổng hóa đơn. Mọi cột là số TOÀN VÒNG ĐỜI công trình.`}>
        <Pill tone="accent">HT {r.ey.year} · {Math.round(r.ey.share * 100)}%</Pill>
      </span>
    );
  }
  if (r.mode === 'split') {
    return (
      <span title={`Không năm nào chiếm ≥ 80% hóa đơn. Các cột theo năm đang lọc; riêng LỢI NHUẬN là số toàn thời gian (riêng năm đang lọc: ${signedMoney(r.profitInYear ?? 0)}).`}>
        <Pill tone="warn">Nhiều năm</Pill>
      </span>
    );
  }
  return null;
}

function Content({ data, years, yearLabel }: { data: ReportData; years: readonly number[]; yearLabel: string }) {
  const mode = useLayoutMode();
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');

  const report = useMemo(() => profitReport(data, years, data.loadedAt), [data, years]);
  const rows = useMemo(() => {
    const list = report.rows.filter((r) => {
      const p = data.projectById.get(r.projectId);
      if (kind && p?.kind !== kind) return false;
      if (status && p?.status !== status) return false;
      return matchesSearch(search, r.name, p?.customer_id ? data.customerName.get(p.customer_id) : null, p?.owner_name);
    });
    return list.sort((a, b) => b.profit - a.profit);
  }, [report, data, kind, status, search]);

  const t = useMemo(() => sumProfitRows(rows), [rows]);
  const navigate = useNavigate();
  const sub = (id: string) => {
    const p = data.projectById.get(id);
    const owner = (p?.customer_id && data.customerName.get(p.customer_id)) || p?.owner_name;
    return [p?.status ? STATUS_LABEL[p.status] : null, owner].filter(Boolean).join(' · ');
  };

  const header = mode === 'phone' ? null : <PageHeader title="Lợi nhuận" />;
  const kindSel = <FilterSelect label="Loại" value={kind} onChange={setKind} options={Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label }))} />;
  const statusSel = <FilterSelect label="Trạng thái" value={status} onChange={setStatus} options={Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }))} />;
  const filters = (
    <FilterBar><SearchBox value={search} onChange={setSearch} placeholder="Tìm công trình, chủ đầu tư" />{kindSel}{statusSel}</FilterBar>
  );

  if (report.rows.length === 0) {
    return (
      <>
        {header}
        <Card><EmptyState icon="savings" title="Chưa có số liệu">{yearLabel} chưa có thu, chi nào. Thử chọn năm khác ở ô chọn năm phía trên.</EmptyState></Card>
      </>
    );
  }

  if (mode === 'phone') {
    return (
      <>
        <PhoneFilters active={[kind, status].filter(Boolean).length} onClear={() => { setKind(''); setStatus(''); }} search={<SearchBox value={search} onChange={setSearch} placeholder="Tìm công trình" />}>{kindSel}{statusSel}</PhoneFilters>
        <PhoneKpis items={[
          { label: 'Tổng đã thu', value: formatMoney(t.received) }, { label: 'Tổng đã chi', value: formatMoney(t.spent) },
          { label: `Lãi / lỗ · ${yearLabel}`, value: <span data-testid="total-profit">{signedMoney(t.profit)}</span>, sub: 'đã thu − đã chi', tone: t.profit >= 0 ? 'pos' : 'neg' },
        ]} />
        {rows.length === 0 ? <Card><EmptyState icon="search_off" title="Không có công trình nào khớp" /></Card> : (
          <MobileList>
            {rows.map((r) => (
              <MobileCard key={r.projectId} onClick={() => navigate(`/cong-trinh/${r.projectId}`)}>
                <MobileRow><b className="min-w-0 truncate">{r.name}</b><b className={`num ${Math.round(r.profit) >= 0 ? 'text-good' : 'text-bad'}`}>{signedMoney(r.profit)}</b></MobileRow>
                <MobileRow meta><span className="min-w-0 truncate">Thu {formatShortMoney(r.received)} · Chi {formatShortMoney(r.spent)}</span>{r.mode !== 'all' ? modeBadge(r) : null}</MobileRow>
              </MobileCard>
            ))}
          </MobileList>
        )}
      </>
    );
  }

  return (
    <>
      {header}
      {filters}
      <KpiStrip items={[
        { label: 'Tổng đã thu', value: <span data-testid="total-received">{formatMoney(t.received)}</span> },
        { label: 'Tổng đã chi', value: <span data-testid="total-spent">{formatMoney(t.spent)}</span> },
        { label: `Lãi / lỗ · ${yearLabel}`, value: <span data-testid="total-profit">{signedMoney(t.profit)}</span>, sub: 'đã thu − đã chi', tone: t.profit >= 0 ? 'pos' : 'neg' },
      ]} />
      <Card>
        <div className="tbl">
          <table data-testid="profit-table">
            <thead>
              <tr>
                <th className="w-[32%]">Công trình</th><th className="!text-right">Đã thu</th>
                <th className="!text-right col-pc" title="Hóa đơn đã thanh toán + tiền đã trả NCC mua nợ + nhân công">Hóa đơn, nhân công</th>
                <th className="!text-right col-pc" title="Tiền đã chi cho thầu phụ">Thầu phụ</th><th className="!text-right col-pc">Chi phí chung</th>
                <th className="!text-right">Tổng đã chi</th><th className="!text-right">Lãi / lỗ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const p = percentOf(r.spent, r.received);
                return (
                  <tr key={r.projectId} data-project={r.projectId} className="cursor-pointer" title="Bấm để mở chi tiết công trình" onClick={() => navigate(`/cong-trinh/${r.projectId}`)}>
                    <td className="max-w-0">
                      <b className="block truncate font-semibold" title={r.name}>{r.name}</b>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted">{modeBadge(r)}<span className="min-w-0 truncate">{sub(r.projectId)}</span></div>
                    </td>
                    <td className="text-right"><Money value={r.received} /></td>
                    <td className="text-right col-pc" title={Math.round(r.supplierPaid) ? `Hóa đơn đã thanh toán: ${formatMoney(r.paidInvoices)} · Đã trả NCC mua nợ: ${formatMoney(r.supplierPaid)}` : undefined}><Money value={r.A} /></td>
                    <td className="text-right col-pc"><Money value={r.B} /></td>
                    <td className="text-right col-pc"><Money value={r.C} /></td>
                    <td className="text-right"><Money value={r.spent} />{Math.round(r.spent) && p !== null ? <div className={`text-[13px] ${r.spent > r.received ? 'text-bad' : 'text-muted'}`}>{p}% đã thu</div> : null}</td>
                    <td className={`num text-right font-semibold ${Math.round(r.profit) >= 0 ? 'text-good' : 'text-bad'}`}>{Math.round(r.profit) ? signedMoney(r.profit) : <span className="font-normal text-faint">—</span>}</td>
                  </tr>
                );
              })}
              {rows.length === 0 ? <tr><td colSpan={7} className="!py-8 text-center text-muted">Không có công trình / chủ đầu tư nào khớp</td></tr> : null}
            </tbody>
            <tfoot>
              <tr>
                <td>{rows.length} công trình</td><td className="text-right"><Money value={t.received} /></td>
                <td className="text-right col-pc"><Money value={t.A} /></td><td className="text-right col-pc"><Money value={t.B} /></td><td className="text-right col-pc"><Money value={t.C} /></td>
                <td className="text-right"><Money value={t.spent} /></td><td className={`text-right ${t.profit >= 0 ? 'text-good' : 'text-bad'}`}><Money value={t.profit} signed /></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
      <KeyHelp title="Cách tính các cột">
        <b>Hóa đơn, nhân công</b> = hóa đơn đã thanh toán lúc mua + tiền đã trả cho NCC mua nợ (thay cho hóa đơn của NCC đó) + lương chấm công.{' '}
        <b>Thầu phụ</b> = tiền đã chi thầu phụ, không phải giá trị HĐ. <b>Chi phí chung</b> = chi phí CÔNG TY trong năm × (số ngày thi công × hệ số k) ÷ tổng của mọi công trình.
        Giá trị hợp đồng, quyết toán, tổng chi phí mọi hóa đơn: bấm vào một công trình để xem.
        {years.length ? <> Khi lọc năm: công trình có một năm chiếm ≥ 80% hóa đơn (<b>HT</b>) chỉ hiện ở năm đó với số cả vòng đời; công trình <b>Nhiều năm</b> hiện số theo năm, riêng lợi nhuận là số toàn thời gian.</> : null}
      </KeyHelp>
    </>
  );
}

export function ProfitPage() {
  const { query, years, yearLabel } = useReport();
  return <ReportBody query={query}>{(data) => <Content data={data} years={years} yearLabel={yearLabel} />}</ReportBody>;
}
