// Bước 1 của nút AI (trước là Chụp đa năng — MP.chupmenu): chụp / chọn ảnh, PDF, Excel; bấm mic để NÓI (ghi âm gửi thẳng cho AI);
// gõ lời nhắn; (không bắt buộc) chọn loại. AI tự nhận: hóa đơn, tiền ứng thầu phụ, thu tiền khách, hợp đồng / dự toán, hợp đồng thầu phụ,
// chấm công, Lưu thông tin (CCCD / danh thiếp / bảng hiệu cửa hàng).
import { useEffect, useRef, useState } from 'react';
import type { ScanRequestKind } from '@shared/scan';
import { ZoomableImage } from '@/components/ui/image-zoom';
import { useLayoutMode } from '@/app/useLayoutMode';
import { Button, Icon } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/misc';
import { PhoneAction } from '@/components/ui/phone';
import { Textarea } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { sizeText } from '@/features/files/rules';
import { ACCEPT_FILES, recordingSupported, type PreparedInput } from './api';

export const KIND_OPTIONS: { value: ScanRequestKind; label: string }[] = [
  { value: 'auto', label: 'AI tự nhận' }, { value: 'invoice', label: 'Hóa đơn' }, { value: 'advance', label: 'Tiền ứng' },
  { value: 'receipt', label: 'Thu tiền' }, { value: 'contract', label: 'Hợp đồng' }, { value: 'subcontract', label: 'HĐ thầu phụ' },
  { value: 'timesheet', label: 'Chấm công' }, { value: 'save_info', label: 'Lưu thông tin' },
];
/** Nút Chụp CCCD ở Danh Bạ (lockKind) */
export const ID_CARD_OPTION = { value: 'id_card' as const, label: 'CCCD' };

const TILE = 'grid min-h-[104px] content-center justify-items-center gap-2 rounded-xl border border-line bg-surface text-[15px] font-medium text-fg active:bg-surface-2 disabled:opacity-40';

/** Ghi âm tối đa 120 giây (WAV 16 kHz ≈ 3,8 MB, base64 ≈ 5,1 MB — dưới giới hạn 7 MB của hàm máy chủ) */
export const MAX_RECORD_SECONDS = 120;

export type AudioClip = { blob: Blob; seconds: number };

type Props = {
  kind: ScanRequestKind;
  setKind: (k: ScanRequestKind) => void;
  /** Loại được phép theo quyền */
  allowed: Partial<Record<ScanRequestKind, boolean>>;
  note: string;
  setNote: (v: string) => void;
  /** Tệp đã chọn (ảnh / PDF / Excel) — xem trước */
  input: PreparedInput | null;
  /** Ảnh / tệp gốc vừa chọn (đang xử lý) */
  onPickFile: (f: File) => void;
  onClearFile: () => void;
  /** Ghi âm xong → gửi luôn cho AI */
  onAudio: (blob: Blob, seconds: number) => void;
  /** Ghi âm còn giữ (AI lỗi / chậm) — gửi lại được, không phải nói lại */
  audio: AudioClip | null;
  onClearAudio: () => void;
  /** Thôi chờ AI — ghi âm, ảnh, lời nhắn vẫn còn */
  onCancel: () => void;
  busy: boolean;
  /** Chữ trên nút lúc chờ thay cho "AI đang đọc…" (đang tự thử lại) */
  busyLabel?: string;
  onRead: () => void;
  /** Chỉ cho đúng 1 loại (nút Chụp CCCD ở Danh Bạ) */
  lockKind?: boolean;
};

/** Ảnh vừa chọn → link xem tạm (tự gỡ khi đổi ảnh) */
export function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) { setUrl(null); return; }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

export function CaptureForm({ kind, setKind, allowed, note, setNote, input, onPickFile, onClearFile, onAudio, audio, onClearAudio, onCancel, busy, busyLabel, onRead, lockKind }: Props) {
  const camRef = useRef<HTMLInputElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const url = useObjectUrl(input?.kind === 'image' ? input.image.blob : null);
  const audioUrl = useObjectUrl(audio?.blob ?? null);
  const [pasteErr, setPasteErr] = useState('');
  const pick = (f: File | undefined | null) => { if (f) { setPasteErr(''); onPickFile(f); } };
  // Ctrl+V ở bất cứ đâu trên màn này: có ảnh / tệp trong bộ nhớ tạm thì nhận; dán chữ vào ô lời nhắn vẫn như thường
  const latest = useRef({ busy, pick });
  latest.current = { busy, pick };
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])][0];
      if (!file || latest.current.busy || document.querySelector('[data-testid="image-zoom"]')) return;
      e.preventDefault();
      latest.current.pick(file);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);
  const pasteButton = async () => {
    setPasteErr('');
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (type) { const blob = await item.getType(type); pick(new File([blob], 'anh-dan.png', { type })); return; }
      }
      setPasteErr('Chưa có ảnh nào được copy — copy ảnh ở Zalo rồi bấm lại.');
    } catch { setPasteErr('Trình duyệt chưa cho đọc bộ nhớ tạm — bấm Ctrl + V để dán.'); }
  };
  // Điện thoại (trang Trợ lý AI): 3 nút lớn Chụp · Nói · Chọn tệp, nút Gửi nằm cố định ở đáy
  const isPhone = useLayoutMode() === 'phone';
  const phone = isPhone && !lockKind;
  /** Máy tính, máy tính bảng ở trang Trợ lý AI: khung thả tệp rộng, hàng nút Chụp · Nói · Chọn tệp · Dán, nút Gửi ở hàng tiêu đề */
  const desk = !isPhone && !lockKind;
  const canRead = !busy && !!allowed[kind] && (!!input || !!note.trim() || !!audio);

  const sendBtn = (
    <Button variant="primary" size={phone || desk ? undefined : 'lg'} data-testid="scan-read" disabled={!canRead} onClick={onRead} className="justify-center">
      <Icon name={busy ? 'hourglass_top' : 'auto_awesome'} />{busy ? 'AI đang đọc…' : 'Gửi cho AI'}
    </Button>
  );

  return (
    <div className="grid gap-3" data-testid="capture-form">
      {phone ? (
        <div className="grid grid-cols-3 gap-2">
          <button type="button" className={TILE} onClick={() => camRef.current?.click()}><Icon name="photo_camera" className="!text-[30px] text-accent" />{input ? 'Chụp lại' : 'Chụp'}</button>
          <Recorder look="tile" disabled={busy || !allowed[kind]} onAudio={onAudio} />
          <button type="button" className={TILE} onClick={() => pickRef.current?.click()}><Icon name="upload_file" className="!text-[30px] text-accent" />{input ? 'Tệp khác' : 'Chọn tệp'}</button>
        </div>
      ) : null}
      {lockKind && kind !== 'id_card' ? <Recorder disabled={busy || !allowed[kind]} onAudio={onAudio} /> : null}
      {audio && audioUrl ? (
        <div className="grid gap-2 rounded-xl border border-accent/40 bg-accent-soft/40 p-3" data-testid="kept-audio">
          <div className="flex items-center gap-2 text-[13px] font-medium">
            <Icon name="graphic_eq" className="text-accent" /><span className="min-w-0 flex-1">Ghi âm {audio.seconds} giây {busy ? '— đang gửi cho AI…' : '— còn giữ, chưa gửi được thì bấm gửi lại'}</span>
            <Button size="icon" variant="ghost" aria-label="Xóa ghi âm" disabled={busy} onClick={onClearAudio}><Icon name="delete" /></Button>
          </div>
          <audio controls src={audioUrl} className="h-9 w-full" aria-label="Nghe lại ghi âm" />
          {busy ? null : <Button variant="primary" className="justify-center" data-testid="resend-audio" disabled={!canRead} onClick={onRead}><Icon name="send" />Gửi lại cho AI</Button>}
        </div>
      ) : null}

      <div
        className={cn('relative grid min-h-[120px] place-items-center overflow-hidden rounded-xl border-2 border-dashed border-line bg-surface-2 text-center text-[13px] text-muted', input && 'border-solid', phone && !input && 'hidden', desk && 'lg:min-h-[180px]', desk && !input && 'cursor-pointer hover:border-accent')}
        onClick={desk && !input ? () => pickRef.current?.click() : undefined}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}
      >
        {url ? (
          <ZoomableImage src={url} alt="Ảnh vừa chọn" className="max-h-[320px]" />
        ) : input && input.kind !== 'image' ? (
          <div className="grid gap-1 p-4" data-testid="picked-file">
            <Icon name={input.kind === 'pdf' ? 'picture_as_pdf' : 'table_view'} className="text-[34px] text-accent" />
            <span className="break-all font-medium text-fg">{input.name}</span>
            <span className="text-[12px]">{input.kind === 'sheet' ? `Excel — đã đọc ${input.text.split('\n').length} dòng` : 'Tệp PDF'} · {sizeText(input.blob.size)}</span>
            {input.fileNote ? <span className={cn('text-[12px]', input.store ? 'text-good' : 'font-semibold text-warn')} data-testid="file-note">{input.fileNote}{input.store ? '' : ' AI vẫn đọc được.'}</span> : null}
          </div>
        ) : (
          desk ? <div className="grid justify-items-center gap-1.5 p-4 text-[14px]"><span className="inline-flex items-center gap-2"><Icon name="add_photo_alternate" className="!text-[24px] text-accent" />Kéo thả, dán ảnh (Ctrl + V) hoặc bấm để chọn tệp</span><span className="text-[13px]">Hóa đơn, phiếu chấm công, ảnh chuyển khoản, hợp đồng, bảng hiệu cửa hàng · ảnh, PDF, Excel</span></div> :
          <div className="grid gap-1 p-4">
            <Icon name="add_photo_alternate" className="text-[30px] text-accent" />
            <span>{lockKind ? (kind === 'shop' ? 'Chụp mặt tiền / bảng hiệu cửa hàng' : 'Chụp hoặc chọn ảnh CCCD') : 'Chụp hóa đơn, phiếu chấm công, bảng hiệu cửa hàng, ảnh chuyển khoản, hợp đồng… hoặc chọn PDF / Excel (CCCD thì chọn loại Lưu thông tin)'}</span>
            <span className="text-[12px] text-faint">Trên máy tính: copy ảnh (Zalo…) rồi bấm Ctrl + V, hoặc kéo tệp thả vào đây</span>
          </div>
        )}
        {input ? (
          <button type="button" aria-label="Bỏ tệp" onClick={onClearFile} className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-surface/90 text-muted shadow hover:text-bad">
            <Icon name="close" className="text-[18px]" />
          </button>
        ) : null}
      </div>
      {phone ? <Button variant="ghost" size="sm" onClick={() => void pasteButton()} className="justify-self-start text-accent" data-testid="scan-paste"><Icon name="content_paste" />Dán ảnh đã copy (Zalo)</Button> : <div className={desk ? 'flex flex-wrap gap-2' : 'grid grid-cols-3 gap-2'}>
        {desk ? <Recorder look="button" disabled={busy || !allowed[kind]} onAudio={onAudio} /> : null}
        <Button onClick={() => camRef.current?.click()} className="justify-center"><Icon name="photo_camera" />{input ? 'Chụp lại' : 'Chụp'}</Button>
        <Button onClick={() => pickRef.current?.click()} className="justify-center"><Icon name="upload" />{input ? 'Tệp khác' : lockKind ? 'Chọn ảnh' : 'Chọn tệp'}</Button>
        <Button onClick={() => void pasteButton()} className="justify-center" data-testid="scan-paste"><Icon name="content_paste" />Dán ảnh</Button>
      </div>}
      {pasteErr ? <span role="alert" className="text-[12px] text-bad">{pasteErr}</span> : null}
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Chụp ảnh" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={pickRef} type="file" accept={lockKind ? 'image/*' : ACCEPT_FILES} className="hidden" data-testid="scan-file" aria-label="Chọn tệp" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />

      {lockKind ? null : (
        <div className="grid gap-1 text-[13px] font-medium text-muted max-sm:gap-2 max-sm:text-[13px]">
          <span>Loại (không bắt buộc — AI tự nhận)</span>
          <div className="flex flex-wrap gap-1.5 max-sm:gap-2" role="radiogroup" aria-label="Loại giấy tờ">
            {KIND_OPTIONS.map((o) => (
              <button
                key={o.value} type="button" role="radio" aria-checked={kind === o.value} disabled={!allowed[o.value]}
                onClick={() => setKind(o.value)}
                className="rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] font-medium text-fg h-9 max-lg:h-10 sm:px-3.5 sm:text-[14px] max-sm:px-3.5 max-sm:text-[14px] disabled:opacity-40 aria-checked:border-accent aria-checked:bg-accent-soft aria-checked:text-accent"
              >{o.label}</button>
            ))}
          </div>
        </div>
      )}

      <label className="grid gap-1 text-[13px] font-medium text-muted max-sm:gap-1.5 max-sm:text-[13px]">
        <span>{lockKind ? (kind === 'shop' ? 'Ghi chú cho AI (không bắt buộc) — cửa hàng bán gì, tốt / rẻ chỗ nào' : 'Ghi chú cho AI') : 'Lời nhắn cho AI (gõ, hoặc dán tin nhắn Zalo)'}</span>
        <Textarea
          aria-label="Ghi chú cho AI" value={note} maxLength={4000} rows={lockKind ? 2 : 3}
          placeholder={lockKind ? (kind === 'shop' ? 'ví dụ: bán tôn lá đủ khổ 20cm tới 1m, giá rẻ nhất Tân Phú' : 'ví dụ: CCCD thợ Hiền') : 'ví dụ: ứng Hà điện nước 5 triệu công trình A Huynh · hóa đơn copha CT A Huynh'}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <p className="m-0 text-[12px] text-muted">AI đọc rồi điền sẵn để anh kiểm tra — app không tự lưu.</p>

      {phone ? <PhoneAction>{sendBtn}</PhoneAction> : desk ? <PageHeader title="Trợ lý AI" actions={sendBtn} /> : sendBtn}
      {/* Lời báo đang tự thử lại: dòng chữ riêng dưới nút (xuống dòng được) — để trong nút thì chữ dài kéo nút tràn ngang trên điện thoại */}
      {busy && busyLabel ? <p className="m-0 text-center text-[12.5px] text-muted" role="status" data-testid="scan-retry-note">{busyLabel}</p> : null}
      {busy ? <Button className="h-auto min-h-9 justify-center whitespace-normal py-1.5 text-center" data-testid="scan-cancel" onClick={onCancel}><Icon name="close" />Thôi chờ (giữ lại ghi âm, ảnh, lời nhắn)</Button> : null}
    </div>
  );
}

/**
 * Nút mic lớn: bấm để nói. Đang ghi có 3 nút: Tạm dừng / Ghi tiếp (các đoạn ghép vào 1 bản ghi), Hủy (bỏ hết), Gửi (gửi cho AI).
 * Trình duyệt không cho ghi âm → ẩn.
 */
function Recorder({ disabled, onAudio, look }: { disabled: boolean; onAudio: (blob: Blob, seconds: number) => void; /** 'tile' = điện thoại, nút lớn ngang hàng Chụp, Chọn tệp · 'button' = máy tính, nút thường. Đang ghi thì khung ghi chiếm cả hàng */ look?: 'tile' | 'button' }) {
  type Rec = { mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; timer: number; /** giây đã ghi của các đoạn trước */ before: number; segStart: number | null; send: boolean };
  const [sec, setSec] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [err, setErr] = useState('');
  const rec = useRef<Rec | null>(null);
  useEffect(() => () => finish(false), []); // eslint-disable-line react-hooks/exhaustive-deps

  const elapsed = (r: Rec) => r.before + (r.segStart ? (Date.now() - r.segStart) / 1000 : 0);

  /** Dừng hẳn: send = true → gửi cho AI; false → bỏ */
  function finish(send: boolean) {
    const r = rec.current;
    if (!r) return;
    window.clearInterval(r.timer);
    r.send = send;
    r.before = elapsed(r); r.segStart = null;
    if (r.mr.state !== 'inactive') r.mr.stop();
    r.stream.getTracks().forEach((t) => t.stop());
    rec.current = null;
    setSec(null); setPaused(false);
  }

  if (!recordingSupported()) return null;

  const start = async () => {
    setErr('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const r: Rec = { mr, stream, chunks: [], timer: 0, before: 0, segStart: Date.now(), send: false };
      mr.ondataavailable = (e) => { if (e.data.size) r.chunks.push(e.data); };
      mr.onstop = () => {
        if (r.send && r.chunks.length) onAudio(new Blob(r.chunks, { type: mr.mimeType || 'audio/webm' }), Math.round(r.before));
      };
      r.timer = window.setInterval(() => {
        const s = elapsed(r);
        setSec(Math.round(s));
        if (s >= MAX_RECORD_SECONDS) finish(true);
      }, 250);
      rec.current = r;
      setSec(0); setPaused(false);
      mr.start();
    } catch {
      setErr('Không mở được micro — anh cho phép trình duyệt dùng micro rồi thử lại.');
    }
  };

  const togglePause = () => {
    const r = rec.current;
    if (!r) return;
    if (r.mr.state === 'recording') { r.before = elapsed(r); r.segStart = null; r.mr.pause(); setPaused(true); }
    else if (r.mr.state === 'paused') { r.segStart = Date.now(); r.mr.resume(); setPaused(false); }
  };

  const on = sec !== null;
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  if (look === 'button' && !on) return (
    <>
      <Button disabled={disabled} onClick={() => void start()} aria-label="Bấm để nói" data-testid="recorder"><Icon name="mic" />Nói</Button>
      {err ? <span className="order-last basis-full text-[13px] text-bad">{err}</span> : null}
    </>
  );
  if (look && !on) return (
    <>
      <button type="button" className={TILE} disabled={disabled} onClick={() => void start()} aria-label="Bấm để nói" data-testid="recorder"><Icon name="mic" className="!text-[30px] text-accent" />Nói</button>
      {err ? <span className="order-last col-span-3 text-[13px] text-bad">{err}</span> : null}
    </>
  );
  return (
    <div className={cn('grid justify-items-center gap-1.5 rounded-xl bg-accent-soft/40 p-3 text-center', look && 'order-first col-span-3 basis-full')} data-testid="recorder">
      {!on ? (
        <>
          <button
            type="button" disabled={disabled} onClick={() => void start()} aria-label="Bấm để nói"
            className="grid h-16 w-16 place-items-center rounded-full bg-accent text-white shadow-md transition disabled:opacity-40"
          >
            <Icon name="mic" className="text-[32px]" />
          </button>
          <span className="text-[13px] font-medium">Bấm để nói</span>
          <span className="text-[12px] text-muted">vd: “Hôm nay ứng Hà điện nước 5 triệu công trình nhà anh Nhật, chuyển khoản”</span>
        </>
      ) : (
        <>
          <div className="flex items-center gap-2 text-[14px] font-semibold" aria-live="polite">
            <span className={paused ? 'size-2.5 rounded-full bg-muted' : 'size-2.5 animate-pulse rounded-full bg-bad'} />
            {paused ? 'Đã tạm dừng' : 'Đang nghe…'} <span className="num">{mmss(sec)}</span>
          </div>
          <div className="grid w-full grid-cols-3 gap-2">
            <Button onClick={() => finish(false)} className="justify-center" aria-label="Hủy ghi âm"><Icon name="delete" />Hủy</Button>
            <Button onClick={togglePause} className="justify-center" aria-label={paused ? 'Ghi tiếp' : 'Tạm dừng'}>
              <Icon name={paused ? 'mic' : 'pause'} />{paused ? 'Ghi tiếp' : 'Tạm dừng'}
            </Button>
            <Button variant="primary" onClick={() => finish(true)} className="justify-center" aria-label="Gửi ghi âm cho AI"><Icon name="send" />Gửi</Button>
          </div>
          <span className="text-[12px] text-muted">Tạm dừng rồi Ghi tiếp để nói thêm — các đoạn tự ghép lại. Tối đa {MAX_RECORD_SECONDS} giây.</span>
        </>
      )}
      {err ? <span className="text-[12px] text-bad">{err}</span> : null}
    </div>
  );
}
