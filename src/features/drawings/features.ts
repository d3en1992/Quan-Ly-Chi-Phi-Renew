// 10 chức năng bản vẽ CAD — MỘT chỗ duy nhất. Nguồn: D:\10-CONG-VIEC\cad-automation\trien-khai-ban-ve\chuc-nang\README.md
// (anh Đen chốt 17/12/2026). Chức năng nào phía CAD chấm đạt thì đổi `status` sang 'trial' / 'ready' ở đây.
// Mã `code` = 2 chữ số đầu tên thư mục chức năng, cũng là cột `feature` của bảng drawing_jobs.

export type FeatureStatus = 'ready' | 'trial' | 'planned';

export type FeatureStep = {
  key: string;      // cột `step` của drawing_jobs
  label: string;
  hint: string;
  time: string;     // mất bao lâu, tốn khoảng bao nhiêu tiền AI
  files: StepFile[];
};

export type StepFile = {
  role: 'ban-ve' | 'anh'; // tên vai bên máy chủ bản vẽ
  label: string;
  accept: string[];       // đuôi file nhận
  hint: string;
};

export type DrawingFeature = {
  code: string;     // '01'..'10'
  folder: string;   // thư mục trong cad-automation\trien-khai-ban-ve\chuc-nang
  name: string;
  short: string;    // tên ngắn trên thẻ
  icon: string;     // Material Symbols
  input: string;
  output: string;
  status: FeatureStatus;
  steps?: FeatureStep[];
};

export const STATUS_LABEL: Record<FeatureStatus, { label: string; tone: 'good' | 'accent' | 'neutral' }> = {
  ready: { label: 'Dùng được', tone: 'good' },
  trial: { label: 'Dùng thử', tone: 'accent' },
  planned: { label: 'Chờ bàn', tone: 'neutral' },
};

const PHOTO = ['.jpg', '.jpeg', '.png', '.webp'];
const sketch: StepFile = { role: 'ban-ve', label: 'Bản phác DWG', accept: ['.dwg'], hint: 'Vẽ đúng tỉ lệ mm, tường nét đôi, có hình khống chế chiều cao' };
/** Cloud Run không nhận gói tin trên 32 MB */
export const MAX_FILE_MB = 31;
const BASE_INPUT = 'Mặt bằng đã chuẩn hóa (đầu ra của chức năng 1)';

/** Điện động lực và chiếu sáng ra chung một bộ: thẻ 3 và thẻ 4 gửi cùng một việc */
const ELECTRIC_STEPS: FeatureStep[] = [
  { key: 'dien-tu-dong', label: 'Tự tạo bản vẽ điện', hint: 'Bản kiến trúc → máy tự đặt ổ cắm, đèn, công tắc, tủ điện theo cách làm của công ty, vẽ trọn bộ', time: '2 đến 5 phút, không tốn tiền AI', files: [{ role: 'ban-ve', label: 'Bản kiến trúc DWG', accept: ['.dwg'], hint: 'Có mặt bằng các tầng, ghi tên phòng, bố trí nội thất' }] },
  { key: 'dien-chi-tiet', label: 'Vẽ chi tiết theo điện đã bố trí', hint: 'Bản đã có tờ cấp nguồn, chiếu sáng → giữ bố trí đó, tính lại CB, dây, vẽ đủ bộ', time: '2 đến 5 phút, không tốn tiền AI', files: [{ role: 'ban-ve', label: 'Bản vẽ điện DWG', accept: ['.dwg'], hint: 'Có tờ mặt bằng cấp nguồn và chiếu sáng từng tầng' }] },
];

export const DRAWING_FEATURES: DrawingFeature[] = [
  {
    code: '01', folder: '01-chuan-hoa', name: 'Chuẩn hóa bản vẽ', short: 'Chuẩn hóa', icon: 'auto_fix_high',
    input: 'Một file DWG có toàn bộ bản vẽ (kiến trúc, kết cấu, điện, nước), hoặc bản phác, ảnh 3D đã chốt',
    output: 'Chính bản vẽ đó chuẩn lại: layer, chữ, dim, đường nét, khung tên, số tờ; DWG 2007 in được A3',
    status: 'trial',
    steps: [
      { key: 'chuan-hoa', label: 'Chuẩn hóa', hint: 'Bộ bản vẽ có sẵn → đúng layer, chữ, dim, nét, khung tên, số tờ', time: '1 đến 5 phút', files: [{ role: 'ban-ve', label: 'File DWG', accept: ['.dwg'], hint: 'Cả bộ kiến trúc, kết cấu, điện, nước đều được' }] },
      { key: 'lam-sach', label: 'Làm sạch bản phác', hint: 'Mặt bằng phác bằng CAD → bộ mặt bằng vật dụng, mặt đứng, mặt cắt', time: '2 đến 3 phút, khoảng 2.000đ tiền AI', files: [sketch] },
      { key: 'mat-tien', label: 'Mặt tiền từ ảnh 3D', hint: 'Bản phác + ảnh phối cảnh đã chốt → mặt đứng, mặt cắt, ban công theo ảnh', time: '3 đến 4 phút, khoảng 4.000đ tiền AI', files: [sketch, { role: 'anh', label: 'Ảnh 3D mặt tiền', accept: PHOTO, hint: 'Chụp thấy trọn mặt tiền, càng thẳng càng đúng số' }] },
    ],
  },
  {
    code: '02', folder: '02-kich-thuoc-cua', name: 'Xuất bản vẽ kích thước và bản vẽ cửa', short: 'Kích thước, cửa', icon: 'straighten',
    input: 'Bộ kiến trúc DWG có mặt bằng các tầng',
    output: 'Mặt bằng bố trí cửa từng tầng có mã và số đo, bảng thống kê cửa, chi tiết từng mã, chi tiết lắp đặt. Tờ kích thước từng tầng làm sau',
    status: 'trial',
    steps: [
      { key: 'cua-tu-dong', label: 'Tự tạo bản vẽ cửa', hint: 'Bản kiến trúc → máy tự tìm cửa, đặt mã, đếm số bộ, vẽ trọn bộ bản vẽ cửa', time: '1 đến 2 phút, không tốn tiền AI', files: [{ role: 'ban-ve', label: 'Bản kiến trúc DWG', accept: ['.dwg'], hint: 'Có mặt bằng các tầng, cột tô đặc, cửa vẽ có cánh mở' }] },
    ],
  },
  {
    code: '03', folder: '03-dien-dong-luc', name: 'Xuất bản vẽ điện động lực', short: 'Điện động lực', icon: 'power',
    input: 'Bộ kiến trúc DWG, hoặc bản đã có mặt bằng điện',
    output: 'Trọn bộ điện: tính tải, sơ đồ tủ, mặt bằng cấp nguồn, chiếu sáng, định vị đèn từng tầng, chi tiết lắp đặt, thống kê thiết bị, CB, dây, ống',
    status: 'trial',
    steps: ELECTRIC_STEPS,
  },
  {
    code: '04', folder: '04-dien-chieu-sang', name: 'Xuất bản vẽ điện chiếu sáng', short: 'Điện chiếu sáng', icon: 'lightbulb',
    input: 'Bộ kiến trúc DWG, hoặc bản đã có mặt bằng điện',
    output: 'Ra chung một bộ với điện động lực (chức năng 3): mặt bằng đèn, công tắc, dây ra đèn, định vị đèn, bảng đếm',
    status: 'trial',
    steps: ELECTRIC_STEPS,
  },
  {
    code: '05', folder: '05-cap-thoat-nuoc', name: 'Xuất bản vẽ cấp thoát nước', short: 'Cấp thoát nước', icon: 'water_drop',
    input: 'Bộ kiến trúc DWG, hoặc bản đã vẽ sẵn đường ống nước',
    output: 'Mặt bằng cấp, mặt bằng thoát từng tầng, sơ đồ nguyên lý, chi tiết từng WC, hộp gen, vị trí bể tự hoại và hố ga, thống kê vật tư; số bản vẽ tổng TBV-N',
    status: 'trial',
    steps: [
      { key: 'nuoc-tu-dong', label: 'Tự tạo bản vẽ nước', hint: 'Bản kiến trúc (mặt bằng, mặt đứng, mặt cắt) → máy tự bố trí ống theo cách làm của công ty, vẽ trọn bộ', time: '2 đến 5 phút, khoảng 300đ tiền AI', files: [{ role: 'ban-ve', label: 'Bản kiến trúc DWG', accept: ['.dwg'], hint: 'Có mặt bằng các tầng, mặt cắt; WC có bồn cầu, lavabo' }] },
      { key: 'nuoc-chi-tiet', label: 'Vẽ chi tiết theo ống đã bố trí', hint: 'Bản đã có mặt bằng cấp, thoát nước → giữ bố trí đó, vẽ thêm đủ bộ chi tiết', time: '2 đến 5 phút, khoảng 300đ tiền AI', files: [{ role: 'ban-ve', label: 'Bản vẽ nước DWG', accept: ['.dwg'], hint: 'Có tờ mặt bằng thoát nước từng tầng đã vẽ ống' }] },
    ],
  },
  {
    code: '06', folder: '06-tran-la-phong', name: 'Xuất bản vẽ trần la phông', short: 'Trần la phông', icon: 'roofing',
    input: BASE_INPUT,
    output: 'Mặt bằng trần từng tầng, cao độ trần, mặt cắt giật cấp, diện tích trần',
    status: 'planned',
  },
  {
    code: '07', folder: '07-op-lat-gach', name: 'Xuất bản vẽ ốp lát gạch', short: 'Ốp lát gạch', icon: 'grid_on',
    input: BASE_INPUT,
    output: 'Mặt bằng lát gạch từng tầng, khai triển ốp tường WC, bảng diện tích và số viên',
    status: 'planned',
  },
  {
    code: '08', folder: '08-mong', name: 'Xuất bản vẽ móng', short: 'Móng', icon: 'foundation',
    input: BASE_INPUT,
    output: 'Mặt bằng móng, định vị tim cọc, chi tiết đài, dầm móng, thống kê thép',
    status: 'planned',
  },
  {
    code: '09', folder: '09-cot-da-san', name: 'Xuất bản vẽ cột, đà, sàn và bố trí thép', short: 'Cột, đà, sàn', icon: 'view_column',
    input: BASE_INPUT,
    output: 'Mặt bằng cột, chi tiết cột, mặt bằng đà sàn, chi tiết đà, thép sàn, thống kê thép',
    status: 'planned',
  },
  {
    code: '10', folder: '10-cau-thang', name: 'Xuất bản vẽ kết cấu cầu thang toàn bộ nhà', short: 'Cầu thang', icon: 'stairs',
    input: BASE_INPUT,
    output: 'Mặt bằng, mặt cắt và thép cầu thang cho tất cả các tầng',
    status: 'planned',
  },
];

/** Lỗi của một file người dùng chọn; null = dùng được */
export function fileProblem(spec: StepFile, file: { name: string; size: number }): string | null {
  const n = file.name.toLowerCase();
  if (!spec.accept.some((x) => n.endsWith(x))) return `Cần file ${spec.accept.join(', ')}`;
  if (file.size <= 0) return 'File trống';
  if (file.size > MAX_FILE_MB * 1024 * 1024) return `File quá ${MAX_FILE_MB} MB`;
  return null;
}

export function featureByCode(code: string): DrawingFeature | undefined {
  return DRAWING_FEATURES.find((f) => f.code === code);
}

/** Tên hiện cho một việc: "Chuẩn hóa bản vẽ · Làm sạch" */
export function jobLabel(feature: string, step: string | null): string {
  const f = featureByCode(feature);
  if (!f) return `Chức năng ${feature}`;
  const s = f.steps?.find((x) => x.key === step);
  return s ? `${f.short} · ${s.label}` : f.short;
}
