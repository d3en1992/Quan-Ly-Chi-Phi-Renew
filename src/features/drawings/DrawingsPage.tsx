// Tab chính "Tối Ưu Bản Vẽ" (ngay trên Trợ lý AI): 3 tab con Chức năng · Việc đã gửi · Chi phí AI.
// 3 khổ: máy tính lưới thẻ 5 cột / bảng · máy tính bảng lưới 3 cột · điện thoại lưới 2 cột, việc dạng thẻ.
// Đợt 1 (18/12/2026): chưa nối máy xử lý — thẻ chức năng mở bảng mô tả; việc đã gửi đọc từ drawing_jobs.
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { pathOfSub } from '@/app/nav';
import { useAccess } from '@/app/auth';
import { useLayoutMode } from '@/app/useLayoutMode';
import { Button, Icon } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm';
import { HBarList, KpiStrip, MobileCard, MobileRow } from '@/components/ui/data';
import { Card, CardHeader, EmptyState, ErrorState, LoadingState, Note, PageHeader, Pill } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { DRAWING_GEMINI_CAP_USD, summarizeDrawingCost } from '@/lib/calc';
import { formatDate, formatMoney } from '@/lib/format';
import { hasLevel } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { JOB_STATUS, useCancelJob, useDrawingData, type DrawingJob } from './api';
import { DRAWING_FEATURES, featureByCode, jobLabel, STATUS_LABEL, type DrawingFeature } from './features';

const usdNum = (n: number) => n.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const usd = (n: number) => usdNum(n) + ' USD';
const dateTime = (iso: string) => `${formatDate(iso)} ${new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;

function Header({ title, sub, actions }: { title: string; sub: string; actions?: ReactNode }) {
  return <div className="hidden sm:block"><PageHeader title={title} sub={sub} actions={actions} /></div>;
}

// ============ Chức năng ============

export function DrawingFeaturesPage() {
  const [open, setOpen] = useState<DrawingFeature | null>(null);
  return (
    <>
      <Header title="Tối Ưu Bản Vẽ" sub="Gửi file DWG, máy trả bộ bản vẽ đúng chuẩn công ty — 10 chức năng làm lần lượt" />
      <div data-testid="drawing-features" className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        {DRAWING_FEATURES.map((f) => {
          const st = STATUS_LABEL[f.status];
          const live = f.status !== 'planned';
          return (
            <button
              key={f.code}
              type="button"
              onClick={() => setOpen(f)}
              data-feature={f.code}
              className={cn(
                'grid min-w-0 content-start gap-1.5 rounded-[var(--r)] border bg-surface p-3 text-left transition hover:border-accent',
                live ? 'border-accent ring-1 ring-accent/40' : 'border-line',
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <Icon name={f.icon} className={cn('text-[22px]', live ? 'text-accent' : 'text-muted')} />
                <small className="num text-[11px] text-faint">{Number(f.code)}</small>
              </span>
              <b className={cn('text-[13.5px] leading-snug', !live && 'text-muted')}>{f.short}</b>
              <span><Pill tone={st.tone}>{st.label}</Pill></span>
            </button>
          );
        })}
      </div>
      <Note>
        Chức năng 1 làm trước; 2 đến 10 lấy mặt bằng đã chuẩn hóa làm đầu vào. Máy xử lý chạy trên Google Cloud Run,
        không cần AutoCAD hay máy nhà — đang đóng gói, gửi việc ngay tại đây khi xong.
      </Note>
      <FeatureSheet feature={open} onClose={() => setOpen(null)} />
    </>
  );
}

function FeatureSheet({ feature: f, onClose }: { feature: DrawingFeature | null; onClose: () => void }) {
  const st = f ? STATUS_LABEL[f.status] : null;
  return (
    <Sheet open={!!f} onOpenChange={(o) => { if (!o) onClose(); }} title={f ? `${Number(f.code)}. ${f.name}` : ''}>
      {f && st ? (
        <>
          <div><Pill tone={st.tone}>{st.label}</Pill></div>
          <section className="grid gap-1 text-[13px]">
            <b className="text-[12px] font-semibold text-muted">Đầu vào</b>
            <p className="m-0">{f.input}</p>
          </section>
          <section className="grid gap-1 text-[13px]">
            <b className="text-[12px] font-semibold text-muted">Đầu ra</b>
            <p className="m-0">{f.output}</p>
          </section>
          {f.steps?.length ? (
            <section className="grid gap-1.5">
              <b className="text-[12px] font-semibold text-muted">Gồm {f.steps.length} phần</b>
              {f.steps.map((s, i) => (
                <div key={s.key} className="grid gap-0.5 rounded-lg border border-line-soft px-3 py-2 text-[13px]">
                  <b>{i + 1}. {s.label}</b>
                  <span className="text-muted">{s.hint}</span>
                  <small className="text-faint">Nhận file: {s.accept.join(', ')}</small>
                </div>
              ))}
            </section>
          ) : null}
          <Note icon="schedule">
            {f.status === 'planned'
              ? 'Chức năng này chưa bàn. Làm xong và chấm đạt bên bộ công cụ bản vẽ thì mở ở đây.'
              : 'Đang đóng gói lên Cloud Run. Xong thì chọn công trình, tải file lên và bấm gửi ngay trong bảng này.'}
          </Note>
        </>
      ) : null}
    </Sheet>
  );
}

// ============ Việc đã gửi ============

export function DrawingJobsPage() {
  const q = useDrawingData();
  const access = useAccess();
  const phone = useLayoutMode() === 'phone';
  const toast = useToast();
  const cancel = useCancelJob();
  const [asking, setAsking] = useState<DrawingJob | null>(null);
  const canEdit = hasLevel(access.permissions, 'drawings', 'add');
  const me = access.profile.id;
  const mayCancel = (j: DrawingJob) => j.status === 'queued' && canEdit && (j.created_by === me || hasLevel(access.permissions, 'drawings', 'full'));

  const header = <Header title="Việc Đã Gửi" sub="Trạng thái các bộ bản vẽ đã gửi, tải kết quả" />;
  if (q.isLoading) return <>{header}<LoadingState /></>;
  if (q.error || !q.data) return <>{header}<ErrorState error={q.error} onRetry={() => void q.refetch()} /></>;
  const { jobs, projectName, userName } = q.data;

  const status = (j: DrawingJob, withProgress = true) => (
    <span className="inline-flex items-center gap-1.5">
      <Pill tone={JOB_STATUS[j.status].tone}>{JOB_STATUS[j.status].label}</Pill>
      {withProgress && j.status === 'running' && j.progress ? <small className="text-muted">{j.progress}</small> : null}
    </span>
  );
  const result = (j: DrawingJob) =>
    j.status === 'failed' ? <span className="text-bad">{j.error ?? 'Lỗi không rõ'}</span>
      : j.output_files.length ? <span>{j.output_files.length} file</span> : <span className="text-faint">—</span>;
  const cancelBtn = (j: DrawingJob) => mayCancel(j)
    ? <Button size="sm" variant="ghost-danger" onClick={(e) => { e.stopPropagation(); setAsking(j); }}>Hủy</Button> : null;

  return (
    <>
      {header}
      {jobs.length === 0 ? (
        <Card>
          <EmptyState icon="architecture" title="Chưa gửi bộ bản vẽ nào">
            Chọn một chức năng ở tab <Link className="text-accent" to={pathOfSub('bvchucnang')}>Chức năng</Link> để gửi file DWG.
          </EmptyState>
        </Card>
      ) : phone ? (
        <div className="grid gap-2">
          {jobs.map((j) => (
            <MobileCard key={j.id}>
              <MobileRow><b className="truncate">{j.title || jobLabel(j.feature, j.step)}</b>{status(j, false)}</MobileRow>
              <MobileRow meta><span className="truncate">{jobLabel(j.feature, j.step)} · {projectName(j.project_id)}</span><span>{formatDate(j.created_at)}</span></MobileRow>
              <MobileRow meta><span className="truncate">{j.status === 'running' && j.progress ? j.progress : result(j)}</span><span className="flex items-center gap-2">{j.gemini_vnd ? `${formatMoney(j.gemini_vnd)}đ` : null}{cancelBtn(j)}</span></MobileRow>
            </MobileCard>
          ))}
        </div>
      ) : (
        <Card>
          <div className="tbl">
            <table>
              <thead>
                <tr><th>Gửi lúc</th><th>Bộ bản vẽ</th><th>Trạng thái</th><th>Chức năng</th><th>Kết quả</th><th className="text-right">Tiền AI</th><th>Công trình</th><th>Người gửi</th><th /></tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.id} data-job={j.id}>
                    <td className="num">{dateTime(j.created_at)}</td>
                    <td className="font-semibold">{j.title || '—'}</td>
                    <td>{status(j)}</td>
                    <td>{jobLabel(j.feature, j.step)}</td>
                    <td>{result(j)}</td>
                    <td className="num text-right">{j.gemini_vnd ? formatMoney(j.gemini_vnd) : '—'}</td>
                    <td>{projectName(j.project_id)}</td>
                    <td>{userName(j.created_by)}</td>
                    <td className="text-right">{cancelBtn(j)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <ConfirmDialog
        open={!!asking}
        onOpenChange={(o) => { if (!o) setAsking(null); }}
        title="Hủy việc này?"
        message={asking ? `"${asking.title || jobLabel(asking.feature, asking.step)}" sẽ không được xử lý nữa. Muốn làm lại thì gửi việc mới.` : ''}
        confirmLabel="Hủy việc"
        danger
        busy={cancel.isPending}
        onConfirm={() => {
          if (!asking) return;
          cancel.mutate(asking.id, {
            onSuccess: () => { toast('Đã hủy việc'); setAsking(null); },
            onError: (e) => { toast(e.message, 'error'); setAsking(null); },
          });
        }}
      />
    </>
  );
}

// ============ Chi phí AI ============

const monthLabel = (key: string) => { const [y, m] = key.split('-'); return `Tháng ${Number(m)}/${y}`; };

export function DrawingCostPage() {
  const q = useDrawingData();
  const sum = useMemo(() => (q.data ? summarizeDrawingCost(q.data.jobs) : null), [q.data]);
  const header = <Header title="Chi Phí AI" sub={`Tiền Gemini của bộ công cụ bản vẽ, trần ${DRAWING_GEMINI_CAP_USD} USD`} />;
  if (q.isLoading) return <>{header}<LoadingState /></>;
  if (q.error || !sum) return <>{header}<ErrorState error={q.error} onRetry={() => void q.refetch()} /></>;

  return (
    <>
      {header}
      <KpiStrip items={[
        { label: 'Đã tốn', value: `${formatMoney(sum.totalVnd)}đ`, sub: usd(sum.totalUsd) },
        { label: `So với trần ${DRAWING_GEMINI_CAP_USD} USD`, value: `${sum.capPct.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`, tone: sum.capPct >= 80 ? 'neg' : '' },
        { label: 'Số việc tính tiền', value: formatMoney(sum.jobs), sub: 'Không tính việc đã hủy' },
      ]} />
      {sum.jobs === 0 ? (
        <Card><EmptyState icon="payments" title="Chưa tốn đồng nào">Máy xử lý ghi tiền Gemini của từng việc khi xong.</EmptyState></Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          <Card>
            <CardHeader title="Theo chức năng" />
            <div className="p-4">
              <HBarList items={sum.byFeature.map((b) => ({
                key: b.key, label: featureByCode(b.key)?.short ?? b.key, value: b.vnd, display: `${formatMoney(b.vnd)}đ`,
              }))} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Theo tháng" />
            <div className="tbl">
              <table>
                <thead><tr><th>Tháng</th><th className="text-right">Số việc</th><th className="text-right">USD</th><th className="text-right">Đồng</th></tr></thead>
                <tbody>
                  {sum.byMonth.map((b) => (
                    <tr key={b.key}>
                      <td>{monthLabel(b.key)}</td>
                      <td className="num text-right">{b.jobs}</td>
                      <td className="num text-right">{usdNum(b.usd)}</td>
                      <td className="num text-right">{formatMoney(b.vnd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
