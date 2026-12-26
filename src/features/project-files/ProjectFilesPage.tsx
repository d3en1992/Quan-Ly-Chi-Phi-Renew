// Thu & Lãi › HỒ SƠ: hợp đồng, dự toán, quyết toán của mọi công trình (từ 2019), tìm theo tên công trình / tên tệp.
import { useMemo, useState } from 'react';
import { useAccess } from '@/app/auth';
import { useYears } from '@/app/year';
import { Icon } from '@/components/ui/button';
import { FilterSelect, SearchBox } from '@/components/ui/data';
import { Card, CardHeader, EmptyState, ErrorState, LoadingState, PageHeader } from '@/components/ui/misc';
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
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [project, setProject] = useState('');
  const seeSettlement = hasLevel(access.permissions, 'receipts');
  const header = <PageHeader title="Hồ Sơ Công Trình" sub="Hợp đồng, dự toán, quyết toán đã lưu" />;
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
  const count = groups.reduce((s, g) => s + g.files.length, 0);
  return (
    <>
      {header}
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Tìm công trình, tên tệp…" className="max-sm:w-full" />
        <FilterSelect label="Loại" value={kind} onChange={setKind} options={FILE_KINDS.filter((k) => k !== 'settlement' || seeSettlement).map((k) => ({ value: k, label: FILE_KIND[k] }))} />
        <FilterSelect label="Công trình" value={project} onChange={setProject} options={projectsQ.data.filter((p) => !p.is_company_overhead && (!yearIds || yearIds.has(p.id) || p.id === project)).map((p) => ({ value: p.id, label: p.name }))} />
        <span className="text-[12.5px] text-muted" data-testid="hoso-count">{groups.length} công trình · {count} tệp</span>
      </div>
      <HiddenSettlementNote />
      {groups.length ? (
        <div className="grid items-start gap-3 lg:grid-cols-2" data-testid="hoso-list">
          {groups.map(({ p, files }) => (
            <Card key={p.id}>
              <CardHeader title={p.name} sub={p.created_year ? String(p.created_year) : undefined} />
              <div className="grid gap-2 px-4 py-2">
                <div className="divide-y divide-line-soft">{files.map((f) => <FileRow key={f.id} file={f} canEdit={canEditRow(access, 'revenue', f.created_by)} />)}</div>
                {project ? <AddFiles projectId={p.id} /> : null}
              </div>
            </Card>
          ))}
        </div>
      ) : <Card><EmptyState icon="folder_open" title={`Chưa có hồ sơ${years.length ? ' trong năm đang chọn' : ''}`}><Icon name="info" className="align-middle !text-[16px]" /> Chọn một công trình ở ô trên để thêm tệp.</EmptyState></Card>}
    </>
  );
}
