// Danh sách tệp hồ sơ của 1 công trình (dùng ở trang Hồ sơ, Chi tiết công trình, Bảng quyết toán). Bấm tên = xem, chỉ lúc đó mới tải tệp.
import { useRef, useState } from 'react';
import { useAccess } from '@/app/auth';
import { Button, Icon } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm';
import { ImageViewer } from '@/components/ui/image-zoom';
import { ErrorState, LoadingState, Note } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { fetchFile, FileViewer, saveBlob } from '@/features/files/FileViewer';
import { sizeText } from '@/features/files/rules';
import { canEditRow } from '@/features/payments/shared';
import { formatMoney } from '@/lib/format';
import { hasLevel } from '@/lib/permissions';
import { FILE_KIND, FILE_KINDS, fileUrl, sortFiles, useAddProjectFile, useDeleteProjectFile, useProjectFiles, type FileKind, type ProjectFile } from './api';

const ICON: Record<string, string> = { pdf: 'picture_as_pdf', xlsx: 'table_view', xls: 'table_view', doc: 'description', docx: 'description', jpg: 'image' };
const extOf = (f: ProjectFile) => f.storage_path.split('.').pop() ?? '';
const canView = (f: ProjectFile) => ['pdf', 'xlsx', 'jpg'].includes(extOf(f));

export function FileRow({ file, canEdit }: { file: ProjectFile; canEdit: boolean }) {
  const toast = useToast();
  const del = useDeleteProjectFile();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const ext = extOf(file);
  const run = async (view: boolean) => {
    setBusy(true);
    try { const u = await fileUrl(file.storage_path); if (view) setUrl(u); else saveBlob(await fetchFile(u), file.name); }
    catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
    finally { setBusy(false); }
  };
  return (
    <div className="flex items-center gap-2 py-1.5" data-testid="project-file">
      <Icon name={ICON[ext] ?? 'draft'} className="shrink-0 text-accent" />
      <button type="button" disabled={busy} className="min-w-0 flex-1 text-left text-[13px] font-medium [overflow-wrap:anywhere] hover:text-accent" title={canView(file) ? 'Xem' : 'Tải về'} onClick={() => void run(canView(file))}>
        {file.name}
        <small className="block font-normal text-muted">{[FILE_KIND[file.kind], file.amount ? formatMoney(file.amount) : '', sizeText(file.size_bytes), file.note].filter(Boolean).join(' · ')}</small>
      </button>
      <Button size="icon" variant="ghost" disabled={busy} aria-label={`Tải về ${file.name}`} onClick={() => void run(false)}><Icon name="download" /></Button>
      {canEdit ? <Button size="icon" variant="ghost-danger" aria-label={`Xóa ${file.name}`} onClick={() => setAsking(true)}><Icon name="delete" /></Button> : null}
      {url && ext === 'jpg' ? <ImageViewer src={url} alt={file.name} onClose={() => setUrl('')} /> : null}
      {url && (ext === 'pdf' || ext === 'xlsx') ? <FileViewer url={url} kind={ext} name={file.name} title={file.name} onClose={() => setUrl('')} /> : null}
      <ConfirmDialog open={asking} onOpenChange={setAsking} title="Xóa tệp khỏi hồ sơ?" danger busy={del.isPending} confirmLabel="Xóa" message={<>“{file.name}” vào Thùng rác, khôi phục lại được.</>}
        onConfirm={() => del.mutate(file.id, { onSuccess: () => { setAsking(false); toast('Đã xóa khỏi hồ sơ'); }, onError: (e) => { setAsking(false); toast(e.message, 'error'); } })} />
    </div>
  );
}

/** Người không có quyền Thu tiền: kho không trả tệp quyết toán (có thể ghi tiền khách đã ứng), nói rõ để khỏi tưởng mất tệp */
export function HiddenSettlementNote() {
  const access = useAccess();
  return hasLevel(access.permissions, 'receipts') ? null : <Note icon="lock"><span data-testid="hoso-locked">Tệp quyết toán đang ẩn với tài khoản này.</span></Note>;
}

export function AddFiles({ projectId }: { projectId: string }) {
  const access = useAccess();
  const toast = useToast();
  const add = useAddProjectFile();
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<FileKind>('estimate');
  if (!hasLevel(access.permissions, 'revenue', 'add')) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {FILE_KINDS.filter((k) => k !== 'settlement' || hasLevel(access.permissions, 'receipts')).map((k) => <Button key={k} size="sm" disabled={add.isPending} onClick={() => { setKind(k); input.current?.click(); }}><Icon name="upload_file" />{add.isPending && kind === k ? 'Đang lưu…' : `Thêm ${FILE_KIND[k].toLocaleLowerCase('vi')}`}</Button>)}
      <input ref={input} type="file" className="hidden" data-testid="project-file-input" aria-label="Chọn tệp hồ sơ" accept="image/*,application/pdf,.pdf,.xlsx,.xls,.doc,.docx"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) add.mutate({ projectId, kind, file, companyId: access.profile.company_id }, { onSuccess: () => toast(`Đã lưu “${file.name}”`), onError: (x) => toast(x.message, 'error') });
        }} />
    </div>
  );
}

export function ProjectFilesSheet({ projectId, projectName, onClose }: { projectId: string; projectName: string; onClose: () => void }) {
  const access = useAccess();
  const q = useProjectFiles();
  const files = sortFiles((q.data ?? []).filter((f) => f.project_id === projectId));
  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }} title={`Hồ sơ · ${projectName}`} wide>
      {q.isPending ? <LoadingState /> : q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : (
        <>
          {files.length ? <div className="divide-y divide-line-soft">{files.map((f) => <FileRow key={f.id} file={f} canEdit={canEditRow(access, 'revenue', f.created_by)} />)}</div>
            : <span className="text-[13px] text-muted">Chưa có hợp đồng, dự toán hay quyết toán nào.</span>}
          <HiddenSettlementNote />
          <AddFiles projectId={projectId} />
        </>
      )}
    </Sheet>
  );
}
