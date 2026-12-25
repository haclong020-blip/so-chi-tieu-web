// Danh mục và từ khoá, giống bản Android.
export const CATEGORIES = [
  { id: "FOOD", label: "Ăn uống", emoji: "🍜", income: false, keywords: ["ăn", "ăn sáng", "ăn trưa", "ăn tối", "phở", "bún", "cơm", "bánh mì", "bánh", "lẩu", "nướng", "cà phê", "cafe", "coffee", "trà sữa", "trà đá", "nước ép", "sinh tố", "bia", "nhậu", "nhà hàng", "quán ăn", "restaurant", "buffet", "pizza", "gà rán", "kfc", "lotteria", "jollibee", "highlands", "starbucks", "phúc long", "the coffee house", "shopeefood", "grabfood", "xôi", "mì", "cháo", "ăn vặt", "kem", "chè"] },
  { id: "GROCERY", label: "Đi chợ", emoji: "🛒", income: false, keywords: ["đi chợ", "chợ", "siêu thị", "winmart", "vinmart", "bách hóa xanh", "bách hoá xanh", "co.opmart", "coopmart", "lotte mart", "big c", "circle k", "familymart", "gs25", "7-eleven", "ministop", "rau", "thịt", "cá", "trứng", "gạo", "trái cây", "hoa quả", "sữa"] },
  { id: "TRANSPORT", label: "Đi lại", emoji: "🛵", income: false, keywords: ["xăng", "đổ xăng", "petrolimex", "gửi xe", "giữ xe", "grab", "grabbike", "grabcar", "xanh sm", "taxi", "xe ôm", "xe buýt", "xe bus", "vé xe", "vé tàu", "vé máy bay", "vietjet", "vietnam airlines", "sửa xe", "rửa xe", "thay nhớt", "cầu đường", "đậu xe", "đỗ xe"] },
  { id: "SHOPPING", label: "Mua sắm", emoji: "🛍️", income: false, keywords: ["quần", "áo", "quần áo", "giày", "dép", "túi", "váy", "mỹ phẩm", "son", "shopee", "lazada", "tiki", "tiktok shop", "điện thoại", "tai nghe", "laptop", "điện máy xanh", "thế giới di động", "fpt shop", "đồ gia dụng", "mua sắm"] },
  { id: "BILLS", label: "Hoá đơn", emoji: "🧾", income: false, keywords: ["tiền điện", "tiền nước", "hóa đơn điện", "hoá đơn điện", "điện lực", "evn", "cấp nước", "internet", "wifi", "tiền mạng", "nạp điện thoại", "nạp tiền điện thoại", "viettel", "vinaphone", "mobifone", "4g", "tiền gas", "gas", "truyền hình"] },
  { id: "HOME", label: "Nhà cửa", emoji: "🏠", income: false, keywords: ["tiền nhà", "tiền trọ", "thuê nhà", "tiền phòng", "chung cư", "phí quản lý", "sửa nhà", "nội thất"] },
  { id: "HEALTH", label: "Sức khoẻ", emoji: "💊", income: false, keywords: ["thuốc", "nhà thuốc", "long châu", "pharmacity", "an khang", "khám", "khám bệnh", "bệnh viện", "phòng khám", "nha khoa", "gym", "bảo hiểm"] },
  { id: "FUN", label: "Giải trí", emoji: "🎬", income: false, keywords: ["xem phim", "cgv", "phim", "netflix", "spotify", "karaoke", "game", "du lịch", "khách sạn", "đi chơi", "vé"] },
  { id: "EDUCATION", label: "Học tập", emoji: "📚", income: false, keywords: ["sách", "học phí", "khóa học", "khoá học", "tiền học", "nhà sách", "fahasa", "văn phòng phẩm"] },
  { id: "FAMILY", label: "Gia đình, quà", emoji: "🎁", income: false, keywords: ["đám cưới", "mừng cưới", "cưới", "quà", "sinh nhật", "biếu", "lì xì", "bố mẹ", "ba mẹ", "bỉm", "từ thiện"] },
  { id: "OTHER", label: "Khác", emoji: "📦", income: false, keywords: [] },
  { id: "SALARY", label: "Lương", emoji: "💼", income: true, keywords: ["lương", "nhận lương", "tiền lương"] },
  { id: "BONUS", label: "Thưởng", emoji: "🏆", income: true, keywords: ["thưởng", "tiền thưởng", "hoa hồng"] },
  { id: "OTHER_INCOME", label: "Thu khác", emoji: "💰", income: true, keywords: [] },
];
export const category = (id) => CATEGORIES.find((c) => c.id === id);
export const categoriesOf = (income) => CATEGORIES.filter((c) => c.income === income);

export const nfc = (s) => s.normalize('NFC');
const fold = (s) => s.toLowerCase().normalize('NFD').replace(/\p{Mn}+/gu, '').replaceAll('đ', 'd');
const words = (s) => nfc(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Từ khoá dài nhất khớp trong câu sẽ thắng. */
export function guessCategory(text, income) {
  const exact = ` ${words(text)} `;
  const folded = fold(exact);
  let best = null;
  let length = 0;
  for (const c of categoriesOf(income)) for (const raw of c.keywords) {
    const k = words(raw);
    // Bỏ dấu rất dễ trùng nghĩa với từ ngắn, nên chỉ áp dụng cho từ khoá đủ dài.
    const hit = exact.includes(` ${k} `) || (k.length >= 5 && folded.includes(` ${fold(k)} `));
    if (hit && k.length > length) { best = c.id; length = k.length; }
  }
  return best ?? (income ? 'OTHER_INCOME' : 'OTHER');
}
