// Tab chính "Trợ lý AI" (nằm dưới Dashboard; điện thoại: nút giữa thanh dưới). 3 khổ:
// máy tính ≥1024 — khung nhập + bảng "AI làm được gì" 2 cột · máy tính bảng 640–1023 — 1 cột rộng · điện thoại — thẻ gọn.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { pathOfSub } from '@/app/nav';
import { useLayoutMode } from '@/app/useLayoutMode';
import { Button, Icon } from '@/components/ui/button';
import { PhoneHeaderActions } from '@/components/ui/phone';
import { AiBadge } from '@/components/ui/ai-badge';
import { PageHeader } from '@/components/ui/misc';
import { ScanWorkspace } from './ScanWorkspace';

const linkCls = 'inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[13px] font-medium text-fg hover:border-accent hover:text-accent';

export function AssistantPage() {
  const mode = useLayoutMode();
  const phone = mode === 'phone';
  // Hướng dẫn cất sau nút ? (25/12/2026): mở trang là thấy ngay chỗ nói / chụp, cần xem mẫu câu thì bấm
  const [help, setHelp] = useState(false);
  const helpBtn = (
    <button type="button" data-testid="ai-help" aria-expanded={help} aria-label="AI làm được gì" title="AI làm được gì, nói thế nào" onClick={() => setHelp((h) => !h)} className={linkCls}>
      <Icon name={help ? 'close' : 'help'} className="text-[18px]" />{help ? 'Đóng hướng dẫn' : 'Hướng dẫn'}
    </button>
  );
  const manual = <Link to={pathOfSub('nhap')} className={linkCls}><Icon name="edit_note" className="text-[18px]" />Nhập tay</Link>;
  return (
    <>
      {phone ? (
        <PhoneHeaderActions>
          <Button size="icon" data-testid="ai-help" aria-expanded={help} aria-label="AI làm được gì" className="border-transparent bg-transparent text-fg" onClick={() => setHelp((h) => !h)}><Icon name={help ? 'close' : 'help'} className="!text-[22px]" /></Button>
        </PhoneHeaderActions>
      ) : (
        <div className="flex flex-wrap items-start gap-3">
          <AiBadge size={44} />
          <div className="min-w-0 flex-1"><PageHeader title="Trợ lý AI" sub="Nói, chụp hoặc gửi tệp. AI điền sẵn, anh kiểm tra rồi lưu" actions={<>{manual}{helpBtn}</>} /></div>
        </div>
      )}
      <ScanWorkspace compact={phone} guide={help} />
    </>
  );
}
