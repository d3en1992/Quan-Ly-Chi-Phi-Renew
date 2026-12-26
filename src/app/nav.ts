// Menu và đường dẫn của mọi tab — MỘT chỗ duy nhất. Menu máy tính, điện thoại, Ctrl K, chặn quyền, bảng Phân quyền
// đều đọc từ đây. Quyền gắn với MỤC DỮ LIỆU (module), không gắn với tab: mỗi tab con gắn đúng 1 mục quyền,
// tab chính hiện khi còn ít nhất 1 tab con được thấy. Chuyển tab con sang tab khác = dời 1 dòng.
// (Gộp 18 mục → 9 tab: tai-lieu/KE-HOACH-GOP-TAB.md)
import type { ModuleKey, PermissionMap } from '@/lib/permissions';
import { canSeeExport, canSeeTrash, hasLevel } from '@/lib/permissions';

/** 'ai' = Trợ lý AI: thấy khi nhập được ít nhất 1 loại AI đọc (Chi phí, Phiếu chi, Doanh thu, Chấm công, Thầu phụ, Danh bạ) */
export type NavModule = ModuleKey | 'trash' | 'export' | 'ai';

export type SubItem = {
  key: string;        // khóa tab con (duy nhất toàn app)
  slug: string;       // đoạn cuối đường dẫn: /<tab>/<slug>
  label: string;      // tên tab con
  short?: string;     // nhãn ngắn trên điện thoại
  hint: string;       // mô tả dưới tiêu đề trang
  module: NavModule;
  aka?: string;       // tên cũ / từ khóa cho Ctrl K (vd "công nợ")
  /** Ẩn khỏi menu, dải tab con, Ctrl K. Dữ liệu, quyền và đường dẫn vẫn còn; bỏ dòng này là hiện lại. */
  hidden?: boolean;
  /** Chỉ làm trên máy tính / máy tính bảng: điện thoại không hiện trong menu, mở đường dẫn thì báo "mở trên máy tính" (anh chốt 25/12/2026) */
  desktopOnly?: boolean;
};

export type NavItem = {
  key: string;        // khóa tab
  path: string;       // đường dẫn
  icon: string;       // Material Symbols
  label: string;      // tên tab
  short?: string;     // nhãn ngắn trên điện thoại (mục Thêm)
  rail?: string;      // nhãn dưới biểu tượng ở cột menu máy tính bảng (92px)
  module?: NavModule; // tab không có tab con
  subs?: SubItem[];   // tab có tab con
  phoneFirst?: string; // điện thoại: tab con mở mặc định (khóa)
  /** Chỉ có dữ liệu của lúc này: chọn năm cũ thì mục mờ đi, trang hiện lời báo thay cho danh sách */
  nowOnly?: boolean;
  /** Nhóm trên menu máy tính: ngăn nhau bằng đường kẻ; ẩn hết tab trong nhóm thì đường kẻ cũng mất */
  group?: 'work' | 'money' | 'tools';
  aka?: string;        // từ khóa Ctrl K của tab không có tab con
  featured?: boolean;  // tab nổi bật (Trợ lý AI): biểu tượng nền chuyển sắc trên menu
};

/** Trợ lý AI (nút AI; trước là Chụp, đường dẫn cũ /chup): ảnh hóa đơn, chuyển khoản, giọng nói, PDF / Excel hợp đồng */
export const AI_TAB: NavItem = { key: 'trolyai', path: '/tro-ly-ai', icon: 'auto_awesome', label: 'Trợ lý AI', module: 'ai', featured: true, group: 'tools' };

export const NAV_TABS: NavItem[] = [
  // ── Việc hằng ngày ──
  { key: 'congtrinh', path: '/cong-trinh', icon: 'construction', label: 'Công Trình', module: 'projects', group: 'work' },
  { key: 'chamcong', path: '/cham-cong', icon: 'calendar_month', label: 'Chấm Công', module: 'timesheets', group: 'work' },
  {
    key: 'chiphi', path: '/chi-phi', icon: 'payments', label: 'Chi Phí', group: 'work',
    subs: [
      { key: 'nhap', slug: 'nhap', label: 'Nhập', hint: 'Nhập hóa đơn, chi phí nhanh hoặc chi tiết', module: 'expenses' },
      { key: 'tracuu', slug: 'tra-cuu', label: 'Tra cứu', hint: 'Tra cứu mọi khoản chi đã nhập (hóa đơn + lương chấm công)', module: 'expense_stats', aka: 'thống kê cp hđ' },
    ],
  },
  {
    key: 'thauphu', path: '/thau-phu', icon: 'engineering', label: 'Thầu Phụ & NCC', short: 'Thầu phụ & NCC', rail: 'Thầu phụ NCC', group: 'work',
    subs: [
      { key: 'hdtp', slug: 'hop-dong', label: 'Thầu phụ', hint: 'Hợp đồng thầu phụ, đã trả, còn nợ', module: 'payables', aka: 'công nợ phải trả' },
      { key: 'ncc', slug: 'ncc', label: 'Nhà cung cấp', short: 'NCC', hint: 'Công nợ nhà cung cấp (hóa đơn mua nợ)', module: 'payables' },
      { key: 'phieuchi', slug: 'phieu-chi', label: 'Phiếu chi', hint: 'Phiếu chi trả thầu phụ và trả nợ nhà cung cấp', module: 'payments', aka: 'chi trả tp ncc' },
    ],
  },
  { key: 'thietbi', path: '/thiet-bi', icon: 'build', label: 'Thiết Bị', short: 'Thiết bị', module: 'equipment', aka: 'theo dõi thiết bị giàn giáo kho', group: 'work', nowOnly: true },
  // ── Tiền với khách ──
  {
    key: 'quyettoan_tab', path: '/quyet-toan', icon: 'request_quote', label: 'Quyết Toán', short: 'Quyết toán', group: 'money',
    subs: [
      { key: 'bangqt', slug: 'bang', label: 'Bảng quyết toán', short: 'Bảng QT', hint: 'Lập tờ quyết toán gửi khách, đối chiếu dự toán, tải Excel / PDF', module: 'settlements', aka: 'phát sinh gửi khách báo giá' },
      { key: 'quyettoan', slug: 'so', label: 'Sổ quyết toán', short: 'Sổ QT', hint: 'Điều chỉnh giá trị hợp đồng khi quyết toán', module: 'settlements' },
    ],
  },
  {
    // Đường dẫn giữ /thu-lai cho dấu trang cũ; Lợi nhuận tách thành tab riêng 26/12/2026
    key: 'thulai', path: '/thu-lai', icon: 'handshake', label: 'Hợp Đồng & Thu', short: 'Hợp đồng & Thu', rail: 'HĐ & Thu', phoneFirst: 'thutien', group: 'money',
    subs: [
      { key: 'hdchinh', slug: 'hop-dong', label: 'Hợp đồng chính', short: 'HĐ chính', hint: 'Hợp đồng chính với khách hàng, mỗi công trình 1 hợp đồng', module: 'revenue', aka: 'doanh thu' },
      { key: 'thutien', slug: 'thu-tien', label: 'Thu tiền', hint: 'Phiếu thu và tiến độ thu theo công trình', module: 'receipts' },
      { key: 'hoso', slug: 'ho-so', label: 'Hồ sơ', hint: 'Hợp đồng, dự toán, quyết toán đã lưu của từng công trình', module: 'revenue', aka: 'hợp đồng dự toán lưu trữ tệp' },
    ],
  },
  { key: 'loinhuan', path: '/loi-nhuan', icon: 'trending_up', label: 'Lợi Nhuận', short: 'Lợi nhuận', module: 'profit', aka: 'lãi lỗ', group: 'money' },
  // Dashboard: đang tắt cho cả công ty (companies.disabled_modules), bật lại ở Cài đặt › Phân quyền
  { key: 'dashboard', path: '/dashboard', icon: 'monitoring', label: 'Dashboard', module: 'dashboard', group: 'money' },
  // ── Công cụ ──
  {
    key: 'kehoach', path: '/ke-hoach', icon: 'view_timeline', label: 'Định Mức', group: 'tools', // tên cũ: Kế Hoạch (đổi 25/12/2026 khi ẩn Tiến độ)
    subs: [
      { key: 'tiendo', slug: 'tien-do', label: 'Tiến độ', hint: 'Kế hoạch thi công, việc trễ, báo cáo Zalo', module: 'schedule', hidden: true }, // anh chốt ẩn 25/12/2026
      { key: 'titrong', slug: 'ti-trong', label: 'Tỉ trọng', hint: 'Chi phí mỗi công trình chia theo nhóm, loại, rổ', module: 'cost_allocation', aka: 'tỉ trọng định mức', desktopOnly: true },
      { key: 'dinhmuc', slug: 'dinh-muc', label: 'Định mức', hint: 'Định mức đã lưu, dùng để báo giá công trình mới', module: 'cost_allocation', desktopOnly: true },
      { key: 'cauhinh', slug: 'cau-hinh', label: 'Cấu hình nhóm', short: 'Cấu hình', hint: 'Loại chi phí → nhóm; luật theo từ khóa', module: 'cost_allocation', desktopOnly: true },
    ],
  },
  {
    // 10 chức năng bản vẽ CAD (cad-automation\trien-khai-ban-ve\chuc-nang); danh sách ở features/drawings/features.ts
    key: 'banve', path: '/ban-ve', icon: 'architecture', label: 'Tối Ưu Bản Vẽ', short: 'Bản vẽ', rail: 'Bản vẽ', group: 'tools',
    subs: [
      { key: 'bvchucnang', slug: 'chuc-nang', label: 'Chức năng', hint: 'Gửi file DWG, máy trả bộ bản vẽ chuẩn công ty', module: 'drawings', aka: 'cad chuẩn hóa bản vẽ', desktopOnly: true },
      { key: 'bvviec', slug: 'viec', label: 'Việc đã gửi', short: 'Việc', hint: 'Trạng thái các bộ bản vẽ đã gửi, tải kết quả', module: 'drawings', desktopOnly: true },
      { key: 'bvchiphi', slug: 'chi-phi-ai', label: 'Chi phí AI', short: 'Chi phí', hint: 'Tiền Gemini theo tháng và theo chức năng', module: 'drawings', desktopOnly: true },
    ],
  },
  AI_TAB,
  {
    key: 'caidat', path: '/cai-dat', icon: 'settings', label: 'Cài Đặt',
    subs: [
      { key: 'danhba', slug: 'danh-ba', label: 'Danh bạ', hint: 'Khách hàng, thầu phụ, nhà cung cấp, công nhân, nhân viên', module: 'contacts' },
      { key: 'danhmuc', slug: 'danh-muc', label: 'Danh mục', hint: 'Danh sách dùng chung khi nhập liệu, thông tin công ty, sao lưu', module: 'catalog', desktopOnly: true },
      { key: 'taikhoan', slug: 'tai-khoan', label: 'Tài khoản', hint: 'Tài khoản đăng nhập', module: 'accounts', desktopOnly: true },
      { key: 'phanquyen', slug: 'phan-quyen', label: 'Phân quyền', hint: 'Vai trò và quyền xem / nhập từng mục', module: 'accounts', aka: 'vai trò quyền', desktopOnly: true },
      { key: 'xuat', slug: 'xuat', label: 'Xuất dữ liệu', short: 'Xuất', hint: 'Chọn loại dữ liệu, công trình, thời gian → file Excel có trình bày', module: 'export', desktopOnly: true },
      { key: 'thungrac', slug: 'thung-rac', label: 'Thùng rác', hint: 'Khôi phục dữ liệu đã xóa', module: 'trash', desktopOnly: true },
    ],
  },
];

/** Trang chi tiết công trình — quyền theo mục Công trình */
export const PROJECT_DETAIL_PATH = '/cong-trinh/:projectId';

/** Điện thoại: nút AI giữa thanh dưới = tab Trợ lý AI */
export const PHONE_CAPTURE: NavItem = AI_TAB;
export const PHONE_MORE_PATH = '/them';

export function canSeeModule(perms: PermissionMap, module: NavModule): boolean {
  if (module === 'trash') return canSeeTrash(perms);
  if (module === 'export') return canSeeExport(perms);
  if (module === 'ai') return (['expenses', 'payments', 'revenue', 'receipts', 'timesheets', 'payables', 'contacts'] as const).some((m) => hasLevel(perms, m, 'add'));
  return hasLevel(perms, module, 'view');
}

export function visibleSubs(perms: PermissionMap, item: NavItem, phone = false): SubItem[] {
  return (item.subs ?? []).filter((s) => !s.hidden && !(phone && s.desktopOnly) && canSeeModule(perms, s.module));
}

export function canSeeItem(perms: PermissionMap, item: NavItem): boolean {
  if (item.subs) return visibleSubs(perms, item).length > 0;
  return item.module ? canSeeModule(perms, item.module) : false;
}

/** Menu đã lọc theo quyền */
export function visibleTabs(perms: PermissionMap): NavItem[] {
  return NAV_TABS.filter((t) => canSeeItem(perms, t));
}

export function subPath(item: NavItem, sub: SubItem): string {
  return `${item.path}/${sub.slug}`;
}

/** Tab con mở khi bấm vào tab (đã lọc quyền). `remembered` = khóa tab con mở lần trước. */
export function defaultSub(perms: PermissionMap, item: NavItem, opts: { remembered?: string | null; phone?: boolean } = {}): SubItem | undefined {
  // Điện thoại mở /<tab> mà cả tab chỉ dùng trên máy tính → vẫn vào tab con đầu tiên để hiện lời báo
  const onPhone = opts.phone ? visibleSubs(perms, item, true) : [];
  const subs = onPhone.length ? onPhone : visibleSubs(perms, item);
  return (
    subs.find((s) => s.key === opts.remembered) ??
    (opts.phone ? subs.find((s) => s.key === item.phoneFirst) : undefined) ??
    subs[0]
  );
}

/** Trang mở đầu sau khi đăng nhập: tab đầu tiên được thấy */
export function firstVisiblePath(perms: PermissionMap): string {
  const tab = visibleTabs(perms)[0];
  if (!tab) return '/khong-co-quyen';
  const sub = defaultSub(perms, tab);
  return sub ? subPath(tab, sub) : tab.path;
}

/** Mục mờ đi trên menu theo năm đang chọn */
export const isDimmed = (key: string, hasThisYear: boolean): boolean => !hasThisYear && !!NAV_TABS.find((t) => t.key === key)?.nowOnly;

export type PhoneTile = { key: string; path: string; icon: string; label: string };
/** Điện thoại: thứ tự ưu tiên lên thanh dưới (anh chốt 26/12/2026: Công trình, Chấm công, AI ở giữa, Chi phí, Thêm).
 *  Mục nào bị ẩn thì mục kế tiếp lên thay, phần còn lại nằm ở trang Thêm. */
const PHONE_ORDER: { key: string; sub?: string; label: string; icon?: string }[] = [
  { key: 'congtrinh', label: 'Công trình' }, { key: 'chamcong', label: 'Chấm công' }, { key: 'chiphi', label: 'Chi phí' },
  { key: 'thauphu', label: 'Thầu phụ' }, { key: 'thietbi', label: 'Thiết bị' }, { key: 'quyettoan_tab', label: 'Quyết toán' },
  { key: 'thulai', label: 'Hợp đồng' }, { key: 'loinhuan', label: 'Lợi nhuận' }, { key: 'dashboard', label: 'Dashboard' },
  { key: 'caidat', sub: 'danhba', label: 'Danh bạ', icon: 'contacts' },
];
export function phoneTabs(perms: PermissionMap): { left: PhoneTile[]; ai: boolean; right: PhoneTile[]; more: PhoneTile[] } {
  const tiles = PHONE_ORDER.flatMap((m): (PhoneTile & { full: string })[] => {
    const item = NAV_TABS.find((t) => t.key === m.key)!;
    if (m.sub) {
      const sub = visibleSubs(perms, item, true).find((x) => x.key === m.sub);
      return sub ? [{ key: sub.key, path: subPath(item, sub), icon: m.icon ?? item.icon, label: m.label, full: sub.label }] : [];
    }
    const ok = item.subs ? visibleSubs(perms, item, true).length > 0 : canSeeItem(perms, item);
    return ok ? [{ key: item.key, path: item.path, icon: item.icon, label: m.label, full: item.short ?? item.label }] : [];
  });
  const ai = canSeeItem(perms, AI_TAB);
  const bar = tiles.slice(0, ai ? 3 : 4), strip = ({ full: _f, ...t }: PhoneTile & { full: string }): PhoneTile => t;
  return { left: bar.slice(0, 2).map(strip), ai, right: bar.slice(2).map(strip), more: tiles.slice(bar.length).map(({ full, ...t }) => ({ ...t, label: full })) };
}
/** Tên các mục chỉ dùng trên máy tính mà tài khoản này được xem (ghi chú cuối trang Thêm) */
export function desktopOnlyNames(perms: PermissionMap): string[] {
  return NAV_TABS.flatMap((item) => {
    const all = visibleSubs(perms, item), locked = all.filter((s) => s.desktopOnly);
    return locked.length && locked.length === all.length ? [item.label] : locked.map((s) => s.label);
  });
}

/** Mọi tab + tab con dạng phẳng (Ctrl K, tìm theo đường dẫn) */
export type NavEntry = { item: NavItem; sub?: SubItem; path: string; label: string; icon: string; aka?: string };
export function allEntries(): NavEntry[] {
  return NAV_TABS.flatMap((item): NavEntry[] =>
    item.subs
      ? item.subs.map((sub) => ({ item, sub, path: subPath(item, sub), label: `${sub.label} · ${item.label}`, icon: item.icon, aka: sub.aka }))
      : [{ item, path: item.path, label: item.label, icon: item.icon, aka: item.aka }],
  );
}

export function canSeeEntry(perms: PermissionMap, e: NavEntry): boolean {
  return e.sub ? !e.sub.hidden && canSeeModule(perms, e.sub.module) : canSeeItem(perms, e.item);
}

/** Tìm tab (và tab con) theo đường dẫn, kể cả chi tiết công trình */
export function findByPath(pathname: string): { item: NavItem; sub?: SubItem } | undefined {
  const p = pathname.replace(/\/+$/, '') || '/';
  for (const item of NAV_TABS) {
    if (p === item.path) return { item };
    if (p.startsWith(item.path + '/')) {
      const slug = p.slice(item.path.length + 1).split('/')[0];
      const sub = item.subs?.find((s) => s.slug === slug);
      if (item.subs && !sub) continue;
      return { item, sub };
    }
  }
  return undefined;
}

/** Tìm tab con theo khóa */
export function findSub(subKey: string): { item: NavItem; sub: SubItem } | undefined {
  for (const item of NAV_TABS) {
    const sub = item.subs?.find((s) => s.key === subKey);
    if (sub) return { item, sub };
  }
  return undefined;
}

/** Đường dẫn của tab con (hoặc của tab không có tab con, vd 'thietbi', 'loinhuan') theo khóa */
export function pathOfSub(subKey: string): string {
  const tab = NAV_TABS.find((t) => t.key === subKey && !t.subs);
  if (tab) return tab.path;
  const f = findSub(subKey);
  if (!f) throw new Error(`Không có tab con ${subKey}`);
  return subPath(f.item, f.sub);
}

/** Đường dẫn cũ (trước khi gộp tab) → mới. Giữ cho dấu trang, lối tắt PWA, link Zalo báo tiến độ. */
export const LEGACY_REDIRECTS: Record<string, string> = {
  '/nhap-chi-phi': pathOfSub('nhap'),
  '/thong-ke-cp-hd': pathOfSub('tracuu'),
  '/chi-tra': pathOfSub('phieuchi'),
  '/cong-no': pathOfSub('hdtp'),
  '/doanh-thu': pathOfSub('hdchinh'),
  '/thu-lai/quyet-toan': pathOfSub('quyettoan'), // tách tab 24/12/2026
  '/thu-lai/bang-quyet-toan': pathOfSub('bangqt'),
  '/thu-lai/loi-nhuan': pathOfSub('loinhuan'), // thành tab riêng 26/12/2026
  '/tien-do': pathOfSub('tiendo'),
  '/cai-dat/thiet-bi': pathOfSub('thietbi'), // tab riêng trở lại 26/12/2026
  '/ti-trong': pathOfSub('titrong'),
  '/danh-ba': pathOfSub('danhba'),
  '/danh-muc': pathOfSub('danhmuc'),
  '/tai-khoan': pathOfSub('taikhoan'),
  '/xuat-du-lieu': pathOfSub('xuat'),
  '/thung-rac': pathOfSub('thungrac'),
  '/chup': AI_TAB.path,
  '/thau-phu/tat-toan': pathOfSub('hdtp'), // tab Tất toán đã bỏ 18/11/2026
};

/** Bảng Phân quyền: nhóm các mục quyền theo tab (thứ tự như menu). Mục chưa nằm trong tab nào → nhóm "Khác". */
export function moduleGroups(): { title: string; modules: ModuleKey[] }[] {
  const out: { title: string; modules: ModuleKey[] }[] = [];
  const seen = new Set<ModuleKey>(); // 1 mục quyền dùng ở 2 tab (vd payables) thì chỉ ghi ở tab đầu
  for (const item of NAV_TABS) {
    const mods = (item.subs ? item.subs.map((s) => s.module) : [item.module]).filter(
      (m): m is ModuleKey => !!m && m !== 'trash' && m !== 'export' && m !== 'ai',
    );
    const uniq = [...new Set(mods)].filter((m) => !seen.has(m));
    uniq.forEach((m) => seen.add(m));
    if (uniq.length) out.push({ title: item.label, modules: uniq });
  }
  return out;
}
