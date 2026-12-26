// Thu & Lãi › HỒ SƠ: hợp đồng, dự toán, quyết toán của mọi công trình (từ 2019), tìm theo tên công trình / tên tệp.
import { useMemo, useState } from 'react';
import { useAccess } from '@/app/auth';
import { useLayoutMode } from '@/app/useLayoutMode';
import { useYears } from '@/app/year';
import { Button, Icon } from '@/components/ui/button';
import { Field, Select } from '@/components/ui/input';
import { MobileList, PhoneAction } from '@/components/ui/phone';
import { Sheet } from '@/components/ui/sheet';
import { FilterBar, FilterSelect, PhoneFilters, SearchBox } from '@/components/ui/data';
import { Card, EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/misc';
import { canEditRow } from '@/features/payments/shared';
import { useProjectsFull } from '@/features/projects/api';
import { useProjectIdsInYear } from '@/features/reports/api';
import { matchesSearch } from '@/features/reports/shared';
import { hasLevel } from '@/lib/permissions';
import { FILE_KIND, FILE_KINDS, sortFiles, useProjectFiles, type FileKind } from './api';
import { AddFiles, FileRow, HiddenSettlementNote } from './ProjectFiles';

export function ProjectFilesPage() {
  const access = useAccess();
  const { years } = useYears();
  const yearIds = useProjectIdsInYear();
  const filesQ = useProjectFiles(), projectsQ = useProjectsFull();
  const phone = useLayoutMode() === 'phone';
  const [adding, setAdding] = useState(false);
  const [addTo, setAddTo] = useState('');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [project, setProject] = useState('');
  const seeSettlement = hasLevel(access.permissions, 'receipts');
  const header = <PageHeader title="Hồ sơ" actions={!phone && hasLevel(access.permissions, 'revenue', 'add') ? <Button variant="primary" data-testid="hoso-add" onClick={() => { setAddTo(project); setAdding(true); }}><Icon name="upload_file" />Thêm hồ sơ</Button> : null} />;
  const groups = useMemo(() => {
    if (!filesQ.data || !projectsQ.data) return [];
    // Đang tìm thì tìm mọi năm
    const inYear = (id: string) => !!q.trim() || !yearIds || yearIds.has(id);
    return projectsQ.data.filter((p) => !p.is_company_overhead && (project ? p.id === project : inYear(p.id))).map((p) => ({
      p, files: sortFiles(filesQ.data.filter((f) => f.project_id === p.id && (!kind || f.kind === (kind as FileKind)) && matchesSearch(q, p.name, p.address, f.name))),
    })).filter((g) => g.files.length || g.p.id === project).sort((a, b) => (b.p.created_year ?? 0) - (a.p.created_year ?? 0) || a.p.name.localeCompare(b.p.name, 'vi'));
  }, [filesQ.data, projectsQ.data, yearIds, q, kind, project]);
  const failed = [filesQ, projectsQ].find((x) => x.isError);
  if (failed) return <>{header}<Card><ErrorState error={failed.error} onRetry={() => void failed.refetch()} /></Card></>;
  if (!filesQ.data || !projectsQ.data) return <>{header}<Card><LoadingState label="Đang tải hồ sơ…" /></Card></>;
  const kindSel = <FilterSelect label="Loại" value={kind} onChange={setKind} options={FILE_KINDS.filter((k) => k !== 'settlement' || seeSettlement).map((k) => ({ value: k, label: FILE_KIND[k] }))} />;
  const projectSel = <FilterSelect label="Công trình" value={project} onChange={setProject} options={projectsQ.data.filter((p) => !p.is_company_overhead && (!yearIds || yearIds.has(p.id) || p.id === project)).map((p) => ({ value: p.id, label: p.name }))} />;
  const count = groups.reduce((s, g) => s + g.files.length, 0);
  return (
    <>
      {header}
      {phone ? (
        <>
          <PhoneFilters active={[kind, project].filter(Boolean).length} onClear={() => { setKind(''); setProject(''); }} search={<SearchBox value={q} onChange={setQ} placeholder="Tìm công trình, tệp" />}>
            {kindSel}{projectSel}
          </PhoneFilters>
          <span className="text-[13px] text-muted" data-testid="hoso-count">{groups.length} công trình · {count} tệp</span>
        </>
      ) : (
        <FilterBar>
          <SearchBox value={q} onChange={setQ} placeholder="Tìm công trình, tên tệp" />{kindSel}{projectSel}
          <span className="text-[13px] text-muted" data-testid="hoso-count">{groups.length} công trình · {count} tệp</span>
        </FilterBar>
      )}
      <HiddenSettlementNote />
      {phone && hasLevel(access.permissions, 'revenue', 'add') ? <PhoneAction><Button variant="primary" data-testid="hoso-add" onClick={() => { setAddTo(project); setAdding(true); }}><Icon name="upload_file" />Thêm hồ sơ</Button></PhoneAction> : null}
      <Sheet open={adding} onOpenChange={setAdding} title="Thêm hồ sơ">
        <Field label="Công trình *"><Select value={addTo} onChange={(e) => setAddTo(e.target.value)}><option value="">Chọn công trình</option>{projectsQ.data.filter((p) => !p.is_company_overhead).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        {addTo ? <><span className="text-[13px] font-medium text-muted">Chọn loại rồi chọn tệp, lưu ngay sau khi chọn</span><AddFiles projectId={addTo} /></> : <span className="text-[14px] text-muted">Chọn công trình trước, rồi chọn tệp.</span>}
      </Sheet>
      {phone && groups.some((g) => g.files.length) ? (
        <div className="grid gap-3" data-testid="hoso-list">
          {groups.filter((g) => g.files.length).map(({ p, files }) => (
            <MobileList key={p.id} title={p.name} count={`${files.length} tệp`}>{files.map((f) => <FileRow key={f.id} file={f} canEdit={canEditRow(access, 'revenue', f.created_by)} />)}</MobileList>
          ))}
        </div>
      ) : groups.some((g) => g.files.length) && !phone ? (
        <Card>
          <div className="tbl" data-testid="hoso-list">
            <table>
              <thead><tr><th className="w-[56%]">Tên tệp</th><th>Loại</th><th className="!text-right col-pc">Giá trị</th><th className="!text-right col-pc">Dung lượng</th><th>Ngày lưu</th><th className="w-[1%]" /></tr></thead>
              {groups.filter((g) => g.files.length).map(({ p, files }) => (
                <tbody key={p.id}>
                  <tr className="gr"><td colSpan={6}>{p.name}{p.created_year ? <span className="font-normal text-muted"> · {p.created_year}</span> : null}</td></tr>
                  {files.map((f) => <FileRow key={f.id} table file={f} canEdit={canEditRow(access, 'revenue', f.created_by)} />)}
                </tbody>
              ))}
            </table>
          </div>
        </Card>
      ) : <Card><EmptyState icon="folder_open" title={`Chưa có hồ sơ${years.length ? ' trong năm đang chọn' : ''}`}><Icon name="info" className="align-middle !text-[16px]" /> Bấm Thêm hồ sơ để thêm tệp.</EmptyState></Card>}
    </>
  );
}
