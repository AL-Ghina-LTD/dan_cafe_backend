/** Static navigation copy (not admin-managed catalogue). Bilingual for customer APIs. */

export const DAN_SERVICES_HUB_STATIC = {
  imagePath: 'assets/images/services/dan_services_menu_bw.png',
  eyebrowEn: 'BEYOND THE CUP',
  eyebrowAr: 'أكثر من قهوة',
  titleEn: 'Dan Services',
  titleAr: 'خدمات دان',
  subtitleEn: 'Business, roastery, events & careers',
  subtitleAr: 'الأعمال، المحمصة، الضيافة والتوظيف',
  headlineEn: 'Dan, for every occasion.',
  headlineAr: 'دان، لكل مناسبة.',
  sublineEn: 'For your business, your gathering and your next career move.',
  sublineAr: 'لأعمالك، لمناسبتك، ولخطوتك المهنية القادمة.',
  footerEn:
    'These are preview forms. They do not send information or create a booking.',
  footerAr: 'هذه نماذج تجريبية. لا تُرسل أي معلومات ولا تُنشئ حجزًا.',
  sections: [
    {
      code: 'BUSINESS' as const,
      titleEn: 'For business',
      titleAr: 'للأعمال',
      metaEn: 'Supply · collaboration · franchise',
      metaAr: 'طلب توريد · تعاون · فرنشايز',
    },
    {
      code: 'ROASTERY' as const,
      titleEn: 'The roastery',
      titleAr: 'المحمصة',
      metaEn: 'Our roastery · crops · coffee supply',
      metaAr: 'عن المحمصة · المحاصيل · طلب توريد القهوة',
    },
    {
      code: 'HOSPITALITY' as const,
      titleEn: 'Hospitality & events',
      titleAr: 'الضيافة والحفلات الخارجية',
      shortTitleAr: 'الضيافة والمناسبات',
      metaEn: 'Dan booth · tailored package · small orders',
      metaAr: 'بوث دان · باقة مخصصة · طلبات صغيرة',
    },
    {
      code: 'CAREERS' as const,
      titleEn: 'Careers',
      titleAr: 'التوظيف',
      metaEn: 'Introduce yourself and your experience',
      metaAr: 'عرّفنا بنفسك وخبراتك',
    },
  ],
};

export const DAN_SERVICES_BUSINESS_STATIC = {
  titleEn: 'Dan for business',
  titleAr: 'دان للأعمال',
  headlineEn: 'Let’s create something together.',
  headlineAr: 'لنصنع شيئًا معًا.',
  sublineEn: 'Choose an enquiry and tell us about your project.',
  sublineAr: 'اختر نوع الطلب وأخبرنا عن مشروعك.',
  noticeEn:
    'Commercial terms need Dan’s review. This preview creates no fees or commitments.',
  noticeAr: 'الشروط التجارية تحتاج مراجعة دان. هذه المعاينة لا تُنشئ رسومًا أو التزامات.',
  enquiries: [
    {
      type: 'SUPPLY' as const,
      titleEn: 'Supply enquiry',
      titleAr: 'طلب توريد',
      metaEn: 'Products and quantities for your business',
      metaAr: 'المنتجات والكميات لعملك',
    },
    {
      type: 'COLLABORATION' as const,
      titleEn: 'Collaboration enquiry',
      titleAr: 'طلب تعاون',
      metaEn: 'An idea, event or partnership with Dan',
      metaAr: 'فكرة أو فعالية أو شراكة مع دان',
    },
    {
      type: 'FRANCHISE' as const,
      titleEn: 'Franchise enquiry',
      titleAr: 'طلب فرنشايز',
      metaEn: 'Franchise and brand agency enquiries',
      metaAr: 'استفسارات الفرنشايز والوكالة',
    },
  ],
};

export const DAN_SERVICES_HOSPITALITY_STATIC = {
  titleEn: 'Hospitality & events',
  titleAr: 'الضيافة والحفلات الخارجية',
  hubTitleAr: 'الضيافة والمناسبات',
  headlineEn: 'Our coffee. Your occasion.',
  headlineAr: 'قهوتنا، حيث تحتفل.',
  sublineEn: 'Dan’s mobile booth offers hot and cold coffee for gatherings and business events.',
  sublineAr: 'بوث دان المتنقل يقدم قهوة ساخنة وباردة للتجمعات وفعاليات الأعمال.',
  imagePath: 'assets/images/services/dan_services_menu_bw.png',
  noticeEn:
    'Corners and packages are sample concepts, not approved offers. Final price and availability need Dan’s confirmation.',
  noticeAr:
    'الكورنر والباقات مفاهيم تجريبية وليست عروضًا معتمدة. السعر النهائي والتوفر يحتاجان تأكيد دان.',
  conceptNoticeEn:
    'The concept includes corner setup and serving cups. Transport, power, water, tax and extras need a final quotation. Availability is not confirmed.',
  conceptNoticeAr:
    'يشمل المفهوم إعداد الكورنر وتقديم الأكواب. النقل والكهرباء والماء والضريبة والإضافات تحتاج عرض سعر نهائي. التوفر غير مؤكد.',
  tiles: [
    {
      code: 'CORNERS' as const,
      titleEn: 'Dan coffee corners',
      titleAr: 'كورنرات قهوة دان',
      metaEn: 'Choose a corner, date and cup count',
      metaAr: 'اختر الكورنر والتاريخ وعدد الأكواب',
    },
    {
      code: 'PACKAGES' as const,
      titleEn: 'Hospitality packages',
      titleAr: 'باقات الضيافة',
      metaEn: 'Tailor cups and drinks',
      metaAr: 'خصص الأكواب والمشروبات',
    },
    {
      code: 'SMALL_ORDER' as const,
      titleEn: 'Small orders',
      titleAr: 'طلبات صغيرة',
      metaEn: 'A short request for a smaller gathering',
      metaAr: 'طلب مختصر لتجمع أصغر',
    },
  ],
};