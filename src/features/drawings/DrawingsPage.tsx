// Tab chính "Tối Ưu Bản Vẽ" (ngay trên Trợ lý AI): 3 tab con Chức năng · Việc đã gửi · Chi phí AI.
// 3 khổ: máy tính lưới thẻ 5 cột / bảng · máy tính bảng lưới 3 cột · điện thoại lưới 2 cột, việc dạng thẻ.
// Chức năng 1 (19/12/2026), 2, 3, 4, 5, 6 (24/12/2026), 7 (25/12/2026) gửi việc được: chọn phần → chọn file → máy chủ Cloud Run làm → tải DWG, xem ảnh ở Việc đã gửi. Còn lại mới có bảng mô tả.
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { pathOfSub } from '@/app/nav';
import { useAccess } from '@/app/auth';
import { useLayoutMode } from '@/app/useLayoutMode';
import { Button, Icon } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm';
import { Combo } from '@/components/ui/combo';
import { HBarList, KpiStrip, MobileCard, MobileRow, Segmented } from '@/components/ui/data';
import { ImageViewer } from '@/components/ui/image-zoom';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/input';
import { Card, CardHeader, EmptyState, ErrorState, LoadingState, Note, PageHeader, Pill } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { findByName } from '@/features/expenses/logic';
import { DRAWING_GEMINI_CAP_USD, summarizeDrawingCost } from '@/lib/calc';
import { formatDate, formatMoney } from '@/lib/format';
import { hasLevel } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { JOB_STATUS, useCancelJob, useDrawingData, useJobLinks, useSendJob, useSyncJobs, type DrawingJob, type SendInput } from './api';
import { DRAWING_FEATURES, featureByCode, fileProblem, jobLabel, STATUS_LABEL, type DrawingFeature, type StepFile } from './features';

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
      <Note>Gửi việc được rồi: chức năng 1 (chuẩn hóa, làm sạch bản phác, mặt tiền từ ảnh 3D), 2 (bản vẽ cửa), 3 và 4 (điện), 5 (cấp thoát nước), 6 (trần la phông), 7 (ốp lát gạch). Các chức năng khác làm lần lượt sau.</Note>
      <FeatureSheet feature={open} onClose={() => setOpen(null)} />
    </>
  );
}

function FeatureSheet({ feature: f, onClose }: { feature: DrawingFeature | null; onClose: () => void }) {
  const st = f ? STATUS_LABEL[f.status] : null;
  const access = useAccess();
  if (f?.steps?.length && hasLevel(access.permissions, 'drawings', 'add')) return <SendSheet key={f.code} feature={f} onClose={onClose} />;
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
          <Note icon="schedule">
            {f.status === 'planned' ? 'Chức năng này chưa bàn. Làm xong và chấm đạt bên bộ công cụ bản vẽ thì mở ở đây.' : 'Tài khoản này chỉ được xem, chưa có quyền gửi bản vẽ.'}
          </Note>
        </>
      ) : null}
    </Sheet>
  );
}

const fileSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Ô chọn một file: điện thoại mở Tệp / Thư viện ảnh, máy tính bấm hoặc kéo thả */
function FilePick({ spec, file, onPick, disabled }: { spec: StepFile; file: File | undefined; onPick: (f: File | undefined) => void; disabled: boolean }) {
  const [over, setOver] = useState(false);
  const problem = file ? fileProblem(spec, file) : null;
  return (
    <div className="grid gap-1">
      <label
        data-testid={`file-${spec.role}`}
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f && !disabled) onPick(f); }}
        className={cn(
          'flex min-w-0 cursor-pointer items-center gap-3 rounded-lg border border-dashed px-3 py-3 text-[13px] transition hover:border-accent focus-within:outline-2 focus-within:outline-accent',
          problem ? 'border-bad' : file ? 'border-solid border-good' : 'border-line', over && 'border-accent bg-accent-soft', disabled && 'pointer-events-none opacity-60',
        )}
      >
        <Icon name={problem ? 'error' : file ? 'check_circle' : spec.role === 'anh' ? 'add_photo_alternate' : 'upload_file'} className={cn('text-[24px]', problem ? 'text-bad' : file ? 'text-good' : 'text-accent')} />
        <span className="grid min-w-0 flex-1">
          <b className="truncate">{file ? file.name : `Chọn ${spec.label}`}</b>
          <small className={problem ? 'text-bad' : 'text-muted'}>{problem ?? (file ? `${spec.label} · ${fileSize(file.size)} · bấm để đổi` : spec.hint)}</small>
        </span>
        {/* DWG: không đặt accept, vì điện thoại không biết loại file này và làm mờ luôn. Kiểm tra đuôi sau khi chọn. */}
        <input type="file" className="sr-only" aria-label={spec.label} disabled={disabled} accept={spec.role === 'anh' ? 'image/jpeg,image/png,image/webp' : undefined}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ''; }} />
      </label>
    </div>
  );
}

/** Bảng gửi việc: chọn phần → chọn file → gửi */
function SendSheet({ feature: f, onClose }: { feature: DrawingFeature; onClose: () => void }) {
  const steps = f.steps ?? [];
  const nav = useNavigate();
  const toast = useToast();
  const data = useDrawingData();
  const [stepKey, setStepKey] = useState(steps[0]!.key);
  const [files, setFiles] = useState<SendInput['files']>({});
  const [title, setTitle] = useState('');
  const [project, setProject] = useState('');
  const [gemini, setGemini] = useState(true);
  const [porch, setPorch] = useState(false);
  const [note, setNote] = useState('');
  const [lift, setLift] = useState<'' | 'co' | 'khong'>('');
  const [pct, setPct] = useState(0);
  const send = useSendJob(setPct);
  const step = steps.find((s) => s.key === stepKey)!;
  const electric = step.key.startsWith('dien-');
  const askLift = electric || step.key === 'tran-tu-dong'; // tự tạo đèn thì ra kèm bộ điện
  const plain = askLift || ['02', '05', '06', '07'].includes(f.code); // chỉ cần file, không dặn thêm
  const projects = data.data?.projects ?? [];
  const picked = findByName(project, projects);
  const busy = send.isPending;
  const missing = step.files.find((x) => !x.optional && !files[x.role]);
  const bad = step.files.some((x) => files[x.role] && fileProblem(x, files[x.role]!));
  const badProject = !!project.trim() && !picked;
  const ready = !missing && !bad && !badProject && !busy;

  const submit = () => send.mutate({
    feature: f.code, step, files, projectId: picked?.id ?? null,
    title: title.trim() || (files['ban-ve']?.name.replace(/\.dwg$/i, '') ?? ''),
    options: step.key === 'chuan-hoa' ? { gemini } : askLift ? { thang_may: lift } : plain ? {} : { nho_chi_tret: porch, ghi_chu: note },
  }, {
    onSuccess: () => { toast('Đã gửi. Máy đang làm, đóng app cũng không sao.'); onClose(); nav(pathOfSub('bvviec')); },
    onError: (e) => toast(e.message, 'error'),
  });

  return (
    <Sheet open onOpenChange={(o) => { if (!o && !busy) onClose(); }} title={`${Number(f.code)}. ${f.name}`}
      footer={(
        <Button variant="primary" className="h-11 flex-1 sm:h-9" disabled={!ready} onClick={submit}>
          {busy ? (pct > 0 ? `Đang tải file lên ${pct}%` : 'Đang tạo việc…') : missing ? `Chưa chọn ${missing.label}` : badProject ? 'Công trình chưa có trong danh mục' : 'Gửi cho máy làm'}
        </Button>
      )}>
      <div role="radiogroup" aria-label="Phần cần làm" className="grid gap-2">
        {steps.map((s) => (
          <button key={s.key} type="button" role="radio" aria-checked={s.key === stepKey} disabled={busy} data-step={s.key} onClick={() => setStepKey(s.key)}
            className={cn('grid gap-0.5 rounded-lg border px-3 py-2.5 text-left text-[13px] transition', s.key === stepKey ? 'border-accent bg-accent-soft ring-1 ring-accent/40' : 'border-line hover:border-accent')}>
            <b>{s.label}</b>
            <span className="text-muted">{s.hint}</span>
            <small className="text-faint">Mất {s.time}</small>
          </button>
        ))}
      </div>
      {step.files.map((x) => (
        <FilePick key={x.role} spec={x} file={files[x.role]} disabled={busy} onPick={(file) => setFiles((o) => ({ ...o, [x.role]: file }))} />
      ))}
      <Field label="Tên bộ bản vẽ" hint={step.key === 'chuan-hoa' || plain ? 'Để trống thì lấy tên file' : 'Nên ghi tên chủ nhà: file có nhiều mặt bằng thì máy dựa vào tên để chọn đúng bộ'}>
        <Input value={title} disabled={busy} maxLength={200} placeholder="VD: Nhà anh Sơn, Âu Cơ" onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Công trình (không bắt buộc)">
        <Combo aria-label="Công trình" value={project} onChange={setProject} items={projects} groupLabel="Công trình" disabled={busy} placeholder="Gõ để tìm" />
      </Field>
      {step.key === 'chuan-hoa' ? (
        <Checkbox checked={gemini} onChange={setGemini} disabled={busy} label="Dùng AI soát số tờ, xếp layer (khoảng 1.500đ)" />
      ) : askLift ? (
        <>
          <div className="grid gap-1.5">
            <span className="text-[12px] font-semibold text-muted">Nhà có thang máy không?</span>
            <Segmented value={lift} onChange={(v) => { if (!busy) setLift(v); }} options={[{ value: '', label: 'Máy tự nhận' }, { value: 'co', label: 'Có' }, { value: 'khong', label: 'Không' }]} />
            <small className="text-muted">Có thang máy: điện 3 pha, CB tổng 63A. Không có: điện 1 pha, CB tổng 50A.</small>
          </div>
          {electric ? (
            <Note>Kết quả là bản nháp, kỹ sư điện phải duyệt trước khi thi công. Một lần gửi ra cả điện động lực và chiếu sáng. Chưa có mạng, tivi, camera. Chỗ máy không chắc thì ghi lại để người xem.</Note>
          ) : (
            <Note>Ra hai file: bộ trần và bộ điện khớp nhau. Phòng ngủ trần phẳng, khách và bếp giật một cấp có LED hắt, vệ sinh chống ẩm cao 2700, 2100 hoặc 1800, quạt hút sát hộp gen. Đo lại đáy đà trước khi đóng khung.</Note>
          )}
        </>
      ) : f.code === '06' ? (
        <Note>Trần vẽ theo đúng đèn trong file: muốn đổi trần thì sửa bản đèn trước. Phòng ngủ trần phẳng, khách và bếp giật một cấp có LED hắt, vệ sinh chống ẩm cao 2700, 2100 hoặc 1800. Quạt hút đặt sát hộp gen. Không đóng trần ở sân, ban công. Đo lại đáy đà trước khi đóng khung.</Note>
      ) : f.code === '07' ? (
        <Note>Kết quả là bản nháp. Nền trong nhà gạch 600x600; sân, mái, nền WC 300x600; tường WC ốp cao bằng trần; cầu thang, ngạch cửa đá hoa cương. Số viên mua đã cộng 5% dự phòng. Chưa tính bếp, mặt tiền, tam cấp. Đọc các dòng "Cần sửa tay", "Cần xem lại" trước khi đặt gạch.</Note>
      ) : f.code === '02' ? (
        <Note>Kết quả là bản nháp. Mặt bằng chỉ có bề rộng nên chiều cao, cách sàn, vật liệu là máy đặt theo chuẩn công ty: đối chiếu mặt đứng rồi mới đặt cửa. Đếm lại số cửa từng tầng, máy có thể sót cửa cuốn, cửa lùa treo ngoài tường, cổng.</Note>
      ) : f.code === '05' ? (
        <Note>Kết quả là bản nháp để kỹ sư duyệt. Bản vẽ thiếu hộp gen, bể tự hoại, hố ga, máy bơm thì máy tự chọn chỗ và ghi lại. Chỗ ống còn đâm nhau máy ghi "Cần sửa tay". Chỉ hợp nhà phố, mặt bằng nằm ngang trong khung tên.</Note>
      ) : (
        <>
          <Checkbox checked={porch} onChange={setPorch} disabled={busy} label="Phần nhô ra trước chỉ cao tầng trệt" />
          <Field label="Dặn thêm cho máy (không bắt buộc)">
            <Textarea value={note} disabled={busy} maxLength={500} placeholder="VD: lửng làm phòng khách, lầu 3 giống lầu 2" onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Note>Kết quả là bản nháp: hợp với nhà phố vuông vức. Nhà đất xéo, cầu thang không quanh thang máy thì máy chưa vẽ được hết, chỗ nào thiếu máy có ghi.</Note>
        </>
      )}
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
  const [openId, setOpenId] = useState<string | null>(null);
  const sync = useSyncJobs(!!q.data?.jobs.some((j) => j.status === 'queued' || j.status === 'running'));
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
      {withProgress && (j.status === 'running' || j.status === 'queued') && j.progress ? <small className="text-muted">{j.progress}</small> : null}
    </span>
  );
  const result = (j: DrawingJob) =>
    j.status === 'failed' ? <span className="text-bad">{j.error ?? 'Lỗi không rõ'}</span>
      : j.output_files.length ? <span className="font-semibold text-accent">Xem, tải {j.output_files.length} file</span> : <span className="text-faint">—</span>;
  const cancelBtn = (j: DrawingJob) => mayCancel(j)
    ? <Button size="sm" variant="ghost-danger" onClick={(e) => { e.stopPropagation(); setAsking(j); }}>Hủy</Button> : null;

  return (
    <>
      {header}
      {sync.error ? <Note icon="cloud_off">{sync.error.message}. App tự hỏi lại sau vài giây.</Note> : null}
      {jobs.length === 0 ? (
        <Card>
          <EmptyState icon="architecture" title="Chưa gửi bộ bản vẽ nào">
            Chọn một chức năng ở tab <Link className="text-accent" to={pathOfSub('bvchucnang')}>Chức năng</Link> để gửi file DWG.
          </EmptyState>
        </Card>
      ) : phone ? (
        <div className="grid gap-2">
          {jobs.map((j) => (
            <MobileCard key={j.id} onClick={() => setOpenId(j.id)}>
              <MobileRow><b className="truncate">{j.title || jobLabel(j.feature, j.step)}</b>{status(j, false)}</MobileRow>
              <MobileRow meta><span className="truncate">{jobLabel(j.feature, j.step)} · {projectName(j.project_id)}</span><span>{formatDate(j.created_at)}</span></MobileRow>
              <MobileRow meta><span className="truncate">{(j.status === 'running' || j.status === 'queued') && j.progress ? j.progress : result(j)}</span><span className="flex items-center gap-2">{j.gemini_vnd ? `${formatMoney(j.gemini_vnd)}đ` : null}{cancelBtn(j)}</span></MobileRow>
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
                  <tr key={j.id} data-job={j.id} className="cursor-pointer" onClick={() => setOpenId(j.id)}>
                    <td className="num">{dateTime(j.created_at)}</td>
                    <td className="font-semibold"><button type="button" className="text-left hover:text-accent">{j.title || '—'}</button></td>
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
      <JobSheet job={jobs.find((j) => j.id === openId) ?? null} projectName={projectName} onClose={() => setOpenId(null)} />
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

/** Chi tiết một việc: tải DWG, xem ảnh từng tờ, chỗ cần người xem lại */
function JobSheet({ job: j, projectName, onClose }: { job: DrawingJob | null; projectName: (id: string | null) => string; onClose: () => void }) {
  const links = useJobLinks(j);
  const [photo, setPhoto] = useState<string | null>(null);
  const dwg = j?.output_files.filter((f) => /\.dwg$/i.test(f.name)) ?? [];
  const png = j?.output_files.filter((f) => /\.png$/i.test(f.name)) ?? [];
  const notes = j?.options.notes ?? [];
  return (
    <Sheet open={!!j} onOpenChange={(o) => { if (!o) onClose(); }} title={j ? j.title || jobLabel(j.feature, j.step) : ''} wide>
      {j ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <Pill tone={JOB_STATUS[j.status].tone}>{JOB_STATUS[j.status].label}</Pill>
            <span>{jobLabel(j.feature, j.step)}</span>
            <span className="text-muted">{[projectName(j.project_id), dateTime(j.created_at), j.options.seconds ? `${j.options.seconds} giây` : null, j.gemini_vnd ? `${formatMoney(j.gemini_vnd)}đ tiền AI` : null].filter(Boolean).join(' · ')}</span>
          </div>
          {j.status === 'failed' ? <p role="alert" className="m-0 rounded-lg bg-bad-soft px-3 py-2.5 text-[13px] text-bad">{j.error ?? 'Lỗi không rõ'}</p> : null}
          {j.status === 'queued' || j.status === 'running' ? <LoadingState label={j.progress ?? 'Đang chờ'} /> : null}
          {j.status === 'done' && links.isLoading ? <LoadingState label="Đang lấy link tải" /> : null}
          {links.error ? <ErrorState error={links.error} onRetry={() => void links.refetch()} /> : null}
          {links.data ? dwg.map((f) => (
            <a key={f.name} href={links.data[f.name]} download={f.name} data-testid="download-dwg"
              className="flex min-w-0 items-center gap-3 rounded-lg bg-accent px-4 py-3 text-[13.5px] font-semibold text-white no-underline">
              <Icon name="download" className="text-[22px]" />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <small className="font-normal">{fileSize(f.size ?? 0)}</small>
            </a>
          )) : null}
          {links.data && png.length ? (
            <section className="grid gap-2">
              <b className="text-[12px] font-semibold text-muted">Xem nhanh {png.length} tờ (bấm để phóng to)</b>
              <div className="grid grid-cols-2 gap-2">
                {png.map((f) => (
                  <button key={f.name} type="button" onClick={() => setPhoto(links.data[f.name] ?? null)} className="grid gap-1 rounded-lg border border-line p-1.5 text-left hover:border-accent">
                    <img src={links.data[f.name]} alt={`Tờ ${f.name.replace(/\.png$/i, '')}`} loading="lazy" className="aspect-[1.41] w-full rounded bg-white object-contain" />
                    <small className="px-1 font-semibold">{f.name.replace(/\.png$/i, '')}</small>
                  </button>
                ))}
              </div>
            </section>
          ) : null}
          {notes.length ? (
            <section className="grid gap-1.5 text-[13px]">
              <b className="text-[12px] font-semibold text-muted">Máy ghi chú, cần người xem ({notes.length})</b>
              <ul className="m-0 grid list-disc gap-1 pl-5">{notes.map((n, i) => <li key={i} className={/^(Phải|Cần) sửa tay/.test(n) ? 'text-bad' : undefined}>{n}</li>)}</ul>
            </section>
          ) : null}
          <small className="text-faint">File gửi: {j.input_files.map((f) => f.name).join(', ')}</small>
        </>
      ) : null}
      {photo ? <ImageViewer src={photo} alt="Tờ bản vẽ" onClose={() => setPhoto(null)} /> : null}
    </Sheet>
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
