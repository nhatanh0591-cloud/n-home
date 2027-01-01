// js/modules/bank-codes.js
// Mã BIN ngân hàng để tạo QR - dùng chung cho web quản lý và app khách.
// Nguồn: https://api.vietqr.io/v2/banks
// Thêm ngân hàng mới vào ô chọn ở index.html thì phải thêm mã ở đây.

const BANK_BINS = {
    'VietcomBank': '970436',
    'VietinBank': '970415',
    'BIDV': '970418',
    'Agribank': '970405',
    'ACB': '970416',
    'Techcombank': '970407',
    'MB Bank': '970422',
    'TPBank': '970423',
    'Sacombank': '970403',
    'VPBank': '970432',
    'HDBank': '970437',
    'OCB': '970448',
    'MSB': '970426',
    'SHB': '970443',
    'SeABank': '970440',
    'VIB': '970441',
    'LienVietPostBank': '970449',
    'Eximbank': '970431',
    'NCB': '970419',
    'VietBank': '970433',
    'BacABank': '970409',
    'KienLongBank': '970452',
    'Nam A Bank': '970428',
    'OceanBank': '970414', // nay là MBV
    'PG Bank': '970430',
    'Cake': '546034',
    'Timo': '963388',
    'Ubank': '546035',
    'MoMo': '971025',
    // Không có trong ô chọn, giữ cho sổ quỹ cũ nếu có
    'HSBC': '458761',
    'StandardChartered': '970410',
    'UOB': '970458',
    'Shinhan': '970424',
    'CIMB': '422589',
    'DongABank': '970406', // nay là Vikki
    'VietABank': '970427',
    'SaigonBank': '970400',
    'ABBank': '970425',
    'VietCapitalBank': '970454',
    'COOPBANK': '970446'
};

// So tên không phân biệt hoa thường và dấu cách ('MBBank' = 'MB Bank')
const normalizeBankName = (name) => String(name || '').toLowerCase().replace(/\s/g, '');

const BINS_BY_NAME = new Map(
    Object.entries(BANK_BINS).map(([name, bin]) => [normalizeBankName(name), bin])
);

/**
 * Lấy mã BIN theo tên ngân hàng.
 * Trả về null nếu không có mã: nơi gọi KHÔNG được tạo QR, tuyệt đối không thay bằng ngân hàng khác.
 */
export function getBankBin(bank) {
    return BINS_BY_NAME.get(normalizeBankName(bank)) || null;
}
