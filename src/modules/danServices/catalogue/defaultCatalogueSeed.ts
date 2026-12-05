/** Idempotent default Dan Services catalogue (matches legacy catalogues.ts + Flutter AR copy). */

export const DEFAULT_CROPS_PAGE = {
  id: 'crops-page',
  titleEn: 'Coffee collection',
  titleAr: 'مجموعة القهوة',
  headlineEn: 'Find your coffee character.',
  headlineAr: 'اكتشف شخصية قهوتك.',
};

export const DEFAULT_ROASTERY = {
  id: 'roastery',
  titleEn: 'Dan roastery',
  titleAr: 'محمصة دان',
  headlineEn: 'Every story starts with a bean.',
  headlineAr: 'من الحبة، تبدأ الحكاية.',
  sublineEn: 'Explore the sample collection or prepare a supply enquiry.',
  sublineAr: 'استكشف المجموعة التجريبية أو جهّز طلب توريد.',
  googleListingNameEn: 'Dan Beverages — General Administration',
  googleListingNameAr: 'دان للمشروبات — الإدارة العامة',
  addressEn: 'Mohammed Al Qazzaz Street, Al Janadiriyah, Riyadh 13612',
  addressAr: 'شارع محمد القزاز، الجنادرية، الرياض 13612',
  phoneE164: '+966112755554',
  phoneDisplay: '+966 11 275 5554',
  latitude: '24.8190681',
  longitude: '46.8770687',
  mapsUrl: 'https://maps.app.goo.gl/cUMey5CxRgSyugky9',
  timezone: 'Asia/Riyadh',
  sourceCheckedOn: '2026-09-10',
  sourceNoteEn: 'Supplied Google Maps listing, checked 10 September 2026.',
  sourceNoteAr: 'قائمة خرائط جوجل المقدمة، تم التحقق 10 سبتمبر 2026.',
  noticeEn:
    'This is the client-supplied roastery. Google lists it as Dan Beverages — General Administration. Call before visiting. It is not a pickup branch.',
  noticeAr:
    'هذه المحمصة المقدمة من العميل. جوجل يعرضها كـ دان للمشروبات — الإدارة العامة. اتصل قبل الزيارة. ليست فرع استلام.',
};

export const DEFAULT_ROASTERY_HOURS = [
  { day: 'SUNDAY' as const, closed: false, open: '09:00', close: '17:00', sortOrder: 0 },
  { day: 'MONDAY' as const, closed: false, open: '09:00', close: '17:00', sortOrder: 1 },
  { day: 'TUESDAY' as const, closed: false, open: '09:00', close: '17:00', sortOrder: 2 },
  { day: 'WEDNESDAY' as const, closed: false, open: '09:00', close: '17:00', sortOrder: 3 },
  { day: 'THURSDAY' as const, closed: false, open: '09:00', close: '17:00', sortOrder: 4 },
  { day: 'FRIDAY' as const, closed: true, open: null, close: null, sortOrder: 5 },
  { day: 'SATURDAY' as const, closed: false, open: '09:00', close: '14:00', sortOrder: 6 },
];

export const DEFAULT_ROASTERY_HOURS_DISPLAY = [
  { textEn: 'Sunday–Thursday 9 am–5 pm', textAr: 'الأحد–الخميس 9 ص–5 م', sortOrder: 0 },
  { textEn: 'Saturday 9 am–2 pm', textAr: 'السبت 9 ص–2 م', sortOrder: 1 },
  { textEn: 'Friday closed', textAr: 'الجمعة: مغلق', sortOrder: 2 },
];

const hospitalityNoticeEn =
  'Corners and packages are sample concepts, not approved offers. Final price and availability need Dan’s confirmation.';
const hospitalityNoticeAr =
  'الكورنر والباقات مفاهيم تجريبية وليست عروضًا معتمدة. السعر النهائي والتوفر يحتاجان تأكيد دان.';
const conceptNoticeEn =
  'The concept includes corner setup and serving cups. Transport, power, water, tax and extras need a final quotation. Availability is not confirmed.';
const conceptNoticeAr =
  'يشمل المفهوم إعداد الكورنر وتقديم الأكواب. النقل والكهرباء والماء والضريبة والإضافات تحتاج عرض سعر نهائي. التوفر غير مؤكد.';

export const DEFAULT_CROPS = [
  {
    id: 'brazil-cerrado',
    nameEn: 'Brazil · Cerrado',
    nameAr: 'البرازيل · سيرادو',
    processEn: 'Natural',
    processAr: 'مجففة طبيعيًا',
    roastEn: 'Medium roast',
    roastAr: 'تحميص متوسط',
    notesEn: 'Chocolate, hazelnut, caramel',
    notesAr: 'شوكولاتة، بندق، كراميل',
    brewEn: 'Espresso & milk',
    brewAr: 'إسبريسو وحليب',
    price: '140.00',
    sortOrder: 0,
  },
  {
    id: 'ethiopia-sidamo',
    nameEn: 'Ethiopia · Sidamo',
    nameAr: 'إثيوبيا · سيدامو',
    processEn: 'Washed',
    processAr: 'مغسولة',
    roastEn: 'Light roast',
    roastAr: 'تحميص فاتح',
    notesEn: 'Jasmine, citrus, tea',
    notesAr: 'ياسمين، حمضيات، شاي',
    brewEn: 'Filter & V60',
    brewAr: 'مقطرة و V60',
    price: '180.00',
    sortOrder: 1,
  },
  {
    id: 'colombia-huila',
    nameEn: 'Colombia · Huila',
    nameAr: 'كولومبيا · هويلا',
    processEn: 'Washed',
    processAr: 'مغسولة',
    roastEn: 'Medium roast',
    roastAr: 'تحميص متوسط',
    notesEn: 'Red apple, honey, cocoa',
    notesAr: 'تفاح أحمر، عسل، كاكاو',
    brewEn: 'Espresso & filter',
    brewAr: 'إسبريسو ومقطرة',
    price: '165.00',
    sortOrder: 2,
  },
  {
    id: 'house-blend',
    nameEn: 'Dan everyday blend',
    nameAr: 'خلطة دان اليومية',
    processEn: 'Brazil–Colombia',
    processAr: 'برازيل–كولومبيا',
    roastEn: 'Medium roast',
    roastAr: 'تحميص متوسط',
    notesEn: 'Cocoa, almond, brown sugar',
    notesAr: 'كاكاو، لوز، سكر بني',
    brewEn: 'Espresso & milk',
    brewAr: 'إسبريسو وحليب',
    price: '150.00',
    sortOrder: 3,
  },
] as const;

export const DEFAULT_CORNERS = [
  {
    id: 'espresso',
    nameEn: 'Espresso corner',
    nameAr: 'كورنر الإسبريسو',
    sizeEn: '2×2 m',
    sizeAr: '٢×٢ م',
    setupEn: 'machine, grinder, one barista, hot and iced Dan drinks',
    setupAr: 'آلة، مطحنة، باريستا واحد، مشروبات دان الساخنة والمثلجة',
    detailEn: '2×2 m · machine, grinder, one barista, hot and iced Dan drinks',
    detailAr: '٢×٢ م · آلة، مطحنة، باريستا واحد، مشروبات دان الساخنة والمثلجة',
    baristas: 1,
    price: '1200.00',
    sortOrder: 0,
    noticeEn: hospitalityNoticeEn,
    noticeAr: hospitalityNoticeAr,
    conceptNoticeEn,
    conceptNoticeAr,
  },
  {
    id: 'brew-bar',
    nameEn: 'Slow brew bar',
    nameAr: 'كورنر القهوة المقطرة',
    sizeEn: '2×1.5 m',
    sizeAr: '٢×١٫٥ م',
    setupEn: 'filter, one barista',
    setupAr: 'تقطير، باريستا واحد',
    detailEn: '2×1.5 m · filter, one barista',
    detailAr: '٢×١٫٥ م · تقطير، باريستا واحد',
    baristas: 1,
    price: '900.00',
    sortOrder: 1,
    noticeEn: hospitalityNoticeEn,
    noticeAr: hospitalityNoticeAr,
    conceptNoticeEn,
    conceptNoticeAr,
  },
  {
    id: 'signature',
    nameEn: 'Dan signature corner',
    nameAr: 'كورنر دان المتكامل',
    sizeEn: '3×2 m',
    sizeAr: '٣×٢ م',
    setupEn: 'espresso and filter, two baristas',
    setupAr: 'إسبريسو وتقطير، باريستا اثنان',
    detailEn: '3×2 m · espresso and filter, two baristas',
    detailAr: '٣×٢ م · إسبريسو وتقطير، باريستا اثنان',
    baristas: 2,
    price: '2200.00',
    sortOrder: 2,
    noticeEn: hospitalityNoticeEn,
    noticeAr: hospitalityNoticeAr,
    conceptNoticeEn,
    conceptNoticeAr,
  },
] as const;

export const DEFAULT_CORNER_CHOICES = [
  { id: 'dan-booth', nameEn: 'Dan coffee booth', nameAr: 'بوث دان للقهوة', priced: false, price: null, sortOrder: 0 },
  { id: 'custom', nameEn: 'Custom corner', nameAr: 'كورنر مخصص', priced: false, price: null, sortOrder: 1 },
  {
    id: 'espresso',
    nameEn: 'Espresso corner',
    nameAr: 'كورنر الإسبريسو',
    priced: true,
    price: '1200.00',
    sortOrder: 2,
  },
  {
    id: 'brew-bar',
    nameEn: 'Slow brew bar',
    nameAr: 'كورنر القهوة المقطرة',
    priced: true,
    price: '900.00',
    sortOrder: 3,
  },
  {
    id: 'signature',
    nameEn: 'Dan signature corner',
    nameAr: 'كورنر دان المتكامل',
    priced: true,
    price: '2200.00',
    sortOrder: 4,
  },
] as const;

export const DEFAULT_PACKAGES = [
  {
    id: 'gathering',
    nameEn: 'Dan gathering',
    nameAr: 'لَمّة دان',
    cups: 50,
    hours: 2,
    baristas: 1,
    cornerId: 'brew-bar',
    price: '950.00',
    sortOrder: 0,
  },
  {
    id: 'occasion',
    nameEn: 'Dan occasion',
    nameAr: 'مناسبة دان',
    cups: 100,
    hours: 3,
    baristas: 1,
    cornerId: 'espresso',
    price: '1750.00',
    sortOrder: 1,
  },
  {
    id: 'celebration',
    nameEn: 'Dan celebration',
    nameAr: 'احتفال دان',
    cups: 200,
    hours: 4,
    baristas: 2,
    cornerId: 'signature',
    price: '2950.00',
    sortOrder: 2,
  },
] as const;

export const CROP_SHARED = {
  form: 'WHOLE_BEAN',
  packWeightKg: '1',
  currencyCode: 'SAR',
  illustrative: true,
  priceLineEn: 'Illustrative price only · not a quote',
  priceLineAr: 'سعر توضيحي فقط · ليس عرض سعر',
  packLineEn: 'Whole beans · sample 1 kg pack',
  packLineAr: 'حبوب كاملة · عبوة تجريبية 1 كجم',
  disclaimerEn:
    'Editable sample content. Names, specifications and prices illustrate the concept only. These are not approved Dan products or offers.',
  disclaimerAr:
    'محتوى تجريبي قابل للتعديل. الأسماء والمواصفات والأسعار توضيحية فقط. هذه ليست منتجات أو عروض دان معتمدة.',
};