// Tab chính "Trợ lý AI" (nằm dưới Dashboard; điện thoại: nút giữa thanh dưới). 3 khổ:
// máy tính ≥1024 — khung nhập + bảng "AI làm được gì" 2 cột · máy tính bảng 640–1023 — 1 cột rộng · điện thoại — thẻ gọn.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { pathOfSub } from '@/app/nav';
import { useLayoutMode } from '@/app/useLayoutMode';
import { Button, Icon } from '@/components/ui/button';
import { PhoneHeaderActions } from '@/components/ui/phone';
import { PageHead, PageHeadSlot } from '@/components/ui/misc';
import { ScanWorkspace } from './ScanWorkspace';

const linkCls = 'inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[14px] font-medium text-muted hover:bg-surface-2 hover:text-fg max-lg:h-11';

export function AssistantPage() {
  const mode = useLayoutMode();
  const phone = mode === 'phone';
  // Hướng dẫn cất sau nút ? (25/12/2026): mở trang là thấy ngay chỗ nói / chụp, cần xem mẫu câu thì bấm
  const [help, setHelp] = useState(false);
  /** Nút Gửi cho AI (CaptureForm) nằm ở hàng tiêu đề như các trang khác */
  const [head, setHead] = useState<HTMLElement | null>(null);
  const helpBtn = (
    <button type="button" data-testid="ai-help" aria-expanded={help} aria-label="AI làm được gì" title="AI làm được gì, nói thế nào" onClick={() => setHelp((h) => !h)} className={linkCls}>
      <Icon name={help ? 'close' : 'help'}  />{help ? 'Đóng hướng dẫn' : 'Hướng dẫn'}
    </button>
  );
  const manual = <Link to={pathOfSub('nhap')} className={linkCls}><Icon name="edit_note"  />Nhập tay</Link>;
  return (
    <>
      {phone ? (
        <PhoneHeaderActions>
          <Button size="icon" data-testid="ai-help" aria-expanded={help} aria-label="AI làm được gì" className="border-transparent bg-transparent text-fg" onClick={() => setHelp((h) => !h)}><Icon name={help ? 'close' : 'help'} className="!text-[22px]" /></Button>
        </PhoneHeaderActions>
      ) : (
        <PageHead title="Trợ lý AI">{manual}{helpBtn}<div ref={setHead} className="flex items-center gap-2 empty:hidden" data-testid="page-actions" /></PageHead>
      )}
      <PageHeadSlot.Provider value={phone ? null : { el: head }}><ScanWorkspace compact={phone} guide={help} /></PageHeadSlot.Provider>
    </>
  );
}
