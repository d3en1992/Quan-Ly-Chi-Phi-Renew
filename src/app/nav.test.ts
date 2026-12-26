import { describe, expect, it } from 'vitest';
import { MODULES, type Level, type ModuleKey, type PermissionMap } from '@/lib/permissions';
import {
  allEntries, canSeeEntry, defaultSub, findByPath, firstVisiblePath, LEGACY_REDIRECTS, moduleGroups, NAV_TABS, phoneTabs, visibleSubs, visibleTabs,
} from './nav';
import { DEFAULT_ROLE_GRID } from './defaultRoles';

const code: Record<string, Level> = { f: 'full', v: 'view', a: 'add', h: 'none' };
function permsFor(col: number): PermissionMap {
  const out: PermissionMap = {};
  for (const [module, ...cells] of DEFAULT_ROLE_GRID) out[module as ModuleKey] = code[cells[col]!]!;
  return out;
}

/** Ai thấy gì theo bảng quyền mặc định (tai-lieu/KE-HOACH-GOP-TAB.md mục 1). Tab không có tab con ghi []. */
const ALL_SUBS = Object.fromEntries(NAV_TABS.map((t) => [t.key, (t.subs ?? []).filter((s) => !s.hidden).map((s) => s.key)]));
const EXPECT: Record<string, Record<string, string[]>> = {
  admin: ALL_SUBS,
  giamdoc: { ...ALL_SUBS, caidat: ['danhba', 'danhmuc', 'xuat', 'thungrac'] },
  // Quản lý: có Thiết bị, Quyết toán, Hợp đồng chính; không có Thu tiền, Lợi nhuận, Dashboard (anh chốt 26/12/2026)
  quanly: Object.fromEntries(Object.entries({ ...ALL_SUBS, thulai: ['hdchinh', 'hoso'], caidat: ['danhba', 'danhmuc', 'xuat', 'thungrac'] }).filter(([k]) => !['banve', 'loinhuan', 'dashboard'].includes(k))),
  ketoan: {
    congtrinh: [], chiphi: ['nhap', 'tracuu'], chamcong: [], thauphu: ['hdtp', 'ncc', 'phieuchi'],
    trolyai: [], caidat: ['danhba', 'xuat', 'thungrac'],
  },
  chixem: { congtrinh: [], chiphi: ['tracuu'], caidat: ['xuat'] },
};
const COLS = ['admin', 'giamdoc', 'quanly', 'ketoan', 'chixem'];

describe('menu theo vai trò', () => {
  COLS.forEach((role, col) => {
    it(role, () => {
      const perms = permsFor(col);
      const seen = Object.fromEntries(visibleTabs(perms).map((t) => [t.key, visibleSubs(perms, t).map((s) => s.key)]));
      expect(seen).toEqual(EXPECT[role]);
    });
  });

  it('menu đúng thứ tự: việc hằng ngày → tiền với khách → công cụ → Cài Đặt', () => {
    expect(NAV_TABS.map((t) => t.label)).toEqual([
      'Công Trình', 'Chấm Công', 'Chi Phí', 'Thầu Phụ & NCC', 'Thiết Bị', 'Quyết Toán', 'Hợp Đồng & Thu', 'Lợi Nhuận', 'Dashboard', 'Định Mức', 'Tối Ưu Bản Vẽ', 'Trợ lý AI', 'Cài Đặt',
    ]);
  });

  it('tab có tab con mà không còn tab con nào được thấy thì ẩn; trang đầu là tab đầu tiên được thấy', () => {
    const perms: PermissionMap = { settlements: 'view' };
    expect(visibleTabs(perms).map((t) => t.key)).toEqual(['quyettoan_tab', 'caidat']);
    expect(firstVisiblePath(perms)).toBe('/quyet-toan/bang');
    expect(firstVisiblePath({})).toBe('/khong-co-quyen');
  });

  it('tab con mặc định: nhớ lần trước nếu còn quyền, điện thoại theo phoneFirst', () => {
    const thulai = NAV_TABS.find((t) => t.key === 'thulai')!;
    const all: PermissionMap = { revenue: 'full', receipts: 'full' };
    expect(defaultSub(all, thulai)?.key).toBe('hdchinh');
    expect(defaultSub(all, thulai, { phone: true })?.key).toBe('thutien');
    expect(defaultSub(all, thulai, { remembered: 'hoso', phone: true })?.key).toBe('hoso');
    expect(defaultSub({ revenue: 'view' }, thulai, { remembered: 'thutien' })?.key).toBe('hdchinh');
    expect(defaultSub({ revenue: 'view' }, thulai, { phone: true })?.key).toBe('hdchinh'); // Quản lý trên điện thoại: không có Thu tiền
  });
});

describe('đường dẫn', () => {
  it('không trùng đường dẫn, khóa tab con không trùng', () => {
    const paths = allEntries().map((e) => e.path);
    expect(new Set(paths).size).toBe(paths.length);
    const keys = NAV_TABS.flatMap((t) => (t.subs ?? []).map((s) => s.key));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('tìm tab theo đường dẫn, kể cả chi tiết công trình và tab con', () => {
    expect(findByPath('/cong-trinh/abc')?.item.key).toBe('congtrinh');
    expect(findByPath('/quyet-toan/so')?.sub?.key).toBe('quyettoan');
    expect(findByPath('/thu-lai')?.item.key).toBe('thulai');
    expect(findByPath('/thu-lai/khong-co')).toBeUndefined();
    expect(findByPath('/dashboard')?.item.key).toBe('dashboard');
  });

  it('mọi đường dẫn cũ đều chuyển tới một tab con có thật', () => {
    const paths = new Set(allEntries().map((e) => e.path));
    expect(Object.keys(LEGACY_REDIRECTS).length).toBe(18); // Thiết Bị, Lợi Nhuận thành tab riêng (đường dẫn trong Cài Đặt, Thu & Lãi chuyển về); tách Quyết Toán; + /chup → Trợ lý AI, /thau-phu/tat-toan → Thầu phụ
    for (const to of Object.values(LEGACY_REDIRECTS)) expect(paths.has(to)).toBe(true);
  });
});

describe('tab con đang ẩn (Tiến độ)', () => {
  it('không có trong menu, Ctrl K; đường dẫn và mục quyền vẫn còn', () => {
    const all = permsFor(0);
    expect(visibleSubs(all, NAV_TABS.find((t) => t.key === 'kehoach')!).map((s) => s.key)).toEqual(['titrong', 'dinhmuc', 'cauhinh']);
    expect(allEntries().filter((e) => canSeeEntry(all, e)).map((e) => e.path)).not.toContain('/ke-hoach/tien-do');
    expect(findByPath('/ke-hoach/tien-do')?.sub?.key).toBe('tiendo');
    expect(LEGACY_REDIRECTS['/tien-do']).toBe('/ke-hoach/tien-do');
    expect(LEGACY_REDIRECTS['/cai-dat/thiet-bi']).toBe('/thiet-bi');
    expect(LEGACY_REDIRECTS['/thu-lai/loi-nhuan']).toBe('/loi-nhuan');
  });
});

describe('thanh dưới điện thoại', () => {
  const bar = (perms: PermissionMap) => { const b = phoneTabs(perms); return [...b.left.map((t) => t.key), ...(b.ai ? ['AI'] : []), ...b.right.map((t) => t.key)]; };
  it('đủ quyền: Công trình, Chấm công, AI ở giữa, Chi phí; phần còn lại ở trang Thêm', () => {
    const all = permsFor(1);
    expect(bar(all)).toEqual(['congtrinh', 'chamcong', 'AI', 'chiphi']);
    expect(phoneTabs(all).more.map((t) => t.key)).toEqual(['thauphu', 'thietbi', 'quyettoan_tab', 'thulai', 'loinhuan', 'dashboard', 'danhba']);
  });
  it('ẩn mục nào thì mục kế tiếp lên thay, không mục nào mất hoặc hiện 2 lần', () => {
    expect(bar({ ...permsFor(1), timesheets: 'none' })).toEqual(['congtrinh', 'chiphi', 'AI', 'thauphu']);
    expect(bar(permsFor(4))).toEqual(['congtrinh', 'chiphi']); // Chỉ xem: không có AI
    expect(phoneTabs(permsFor(4)).more).toEqual([]);
    expect(phoneTabs(permsFor(2)).more.map((t) => t.key)).not.toContain('loinhuan');
    for (const c of [0, 1, 2, 3, 4]) { const b = phoneTabs(permsFor(c)); const k = [...b.left, ...b.right, ...b.more].map((t) => t.key); expect(new Set(k).size).toBe(k.length); }
  });
});

describe('bảng Phân quyền', () => {
  it('mọi mục quyền nằm trong đúng 1 nhóm tab', () => {
    const mods = moduleGroups().flatMap((g) => g.modules);
    expect([...mods].sort()).toEqual([...MODULES].sort());
    expect(new Set(mods).size).toBe(mods.length);
  });
});
