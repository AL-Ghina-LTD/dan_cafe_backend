import {
  CONCEPT_NOTICE,
  CROP_DISCLAIMER,
  CROP_PACK_LINE,
  CROP_PRICE_LINE,
  HOSPITALITY_NOTICE,
} from './notices';

/** Source English copy only — Flutter localizes for display. */

export const DAN_SERVICES_HUB = {
  imagePath: 'assets/images/services/dan_services_menu_bw.png',
  eyebrow: 'BEYOND THE CUP',
  title: 'Dan Services',
  subtitle: 'Business, roastery, events & careers',
  headline: 'Dan, for every occasion.',
  subline: 'For your business, your gathering and your next career move.',
  footer: 'These are preview forms. They do not send information or create a booking.',
  sections: [
    {
      code: 'BUSINESS' as const,
      title: 'For business',
      meta: 'Supply · collaboration · franchise',
    },
    {
      code: 'ROASTERY' as const,
      title: 'The roastery',
      meta: 'Our roastery · crops · coffee supply',
    },
    {
      code: 'HOSPITALITY' as const,
      title: 'Hospitality & events',
      meta: 'Dan booth · tailored package · small orders',
    },
    {
      code: 'CAREERS' as const,
      title: 'Careers',
      meta: 'Introduce yourself and your experience',
    },
  ],
};

export const DAN_SERVICES_BUSINESS = {
  title: 'Dan for business',
  headline: 'Let’s create something together.',
  subline: 'Choose an enquiry and tell us about your project.',
  notice: 'Commercial terms need Dan’s review. This preview creates no fees or commitments.',
  enquiries: [
    {
      type: 'SUPPLY' as const,
      title: 'Supply enquiry',
      meta: 'Products and quantities for your business',
    },
    {
      type: 'COLLABORATION' as const,
      title: 'Collaboration enquiry',
      meta: 'An idea, event or partnership with Dan',
    },
    {
      type: 'FRANCHISE' as const,
      title: 'Franchise enquiry',
      meta: 'Franchise and brand agency enquiries',
    },
  ],
};

export const DAN_SERVICES_ROASTERY = {
  id: 'roastery' as const,
  title: 'Dan roastery',
  headline: 'Every story starts with a bean.',
  subline: 'Explore the sample collection or prepare a supply enquiry.',
  isPickupBranch: false as const,
  googleListingName: 'Dan Beverages — General Administration',
  address: 'Mohammed Al Qazzaz Street, Al Janadiriyah, Riyadh 13612',
  phoneE164: '+966112755554',
  phoneDisplay: '+966 11 275 5554',
  latitude: 24.8190681,
  longitude: 46.8770687,
  mapsUrl: 'https://maps.app.goo.gl/cUMey5CxRgSyugky9',
  timezone: 'Asia/Riyadh',
  sourceCheckedOn: '2026-09-10',
  sourceNote: 'Supplied Google Maps listing, checked 10 September 2026.',
  notice:
    'This is the client-supplied roastery. Google lists it as Dan Beverages — General Administration. Call before visiting. It is not a pickup branch.',
  hours: [
    { day: 'SUNDAY' as const, closed: false, open: '09:00', close: '17:00' },
    { day: 'MONDAY' as const, closed: false, open: '09:00', close: '17:00' },
    { day: 'TUESDAY' as const, closed: false, open: '09:00', close: '17:00' },
    { day: 'WEDNESDAY' as const, closed: false, open: '09:00', close: '17:00' },
    { day: 'THURSDAY' as const, closed: false, open: '09:00', close: '17:00' },
    { day: 'FRIDAY' as const, closed: true, open: null, close: null },
    { day: 'SATURDAY' as const, closed: false, open: '09:00', close: '14:00' },
  ],
  hoursDisplay: [
    'Sunday–Thursday 9 am–5 pm',
    'Saturday 9 am–2 pm',
    'Friday closed',
  ],
};

export type DanServicesCropId =
  | 'brazil-cerrado'
  | 'ethiopia-sidamo'
  | 'colombia-huila'
  | 'house-blend';

const cropShared = {
  form: 'WHOLE_BEAN' as const,
  packWeightKg: 1 as const,
  currencyCode: 'SAR' as const,
  illustrative: true as const,
  priceLine: CROP_PRICE_LINE,
  packLine: CROP_PACK_LINE,
  disclaimer: CROP_DISCLAIMER,
};

export const DAN_SERVICES_CROPS = [
  {
    id: 'brazil-cerrado' as const,
    name: 'Brazil · Cerrado',
    process: 'Natural',
    roast: 'Medium roast',
    notes: 'Chocolate, hazelnut, caramel',
    brew: 'Espresso & milk',
    price: '140.00',
    ...cropShared,
  },
  {
    id: 'ethiopia-sidamo' as const,
    name: 'Ethiopia · Sidamo',
    process: 'Washed',
    roast: 'Light roast',
    notes: 'Jasmine, citrus, tea',
    brew: 'Filter & V60',
    price: '180.00',
    ...cropShared,
  },
  {
    id: 'colombia-huila' as const,
    name: 'Colombia · Huila',
    process: 'Washed',
    roast: 'Medium roast',
    notes: 'Red apple, honey, cocoa',
    brew: 'Espresso & filter',
    price: '165.00',
    ...cropShared,
  },
  {
    id: 'house-blend' as const,
    name: 'Dan everyday blend',
    process: 'Brazil–Colombia',
    roast: 'Medium roast',
    notes: 'Cocoa, almond, brown sugar',
    brew: 'Espresso & milk',
    price: '150.00',
    ...cropShared,
  },
] as const;

export const DAN_SERVICES_CROPS_PAGE = {
  title: 'Coffee collection',
  headline: 'Find your coffee character.',
};

export const DAN_SERVICES_HOSPITALITY = {
  title: 'Hospitality & events',
  headline: 'Our coffee. Your occasion.',
  subline: 'Dan’s mobile booth offers hot and cold coffee for gatherings and business events.',
  imagePath: 'assets/images/services/dan_services_menu_bw.png',
  notice: HOSPITALITY_NOTICE,
  conceptNotice: CONCEPT_NOTICE,
  tiles: [
    {
      code: 'CORNERS' as const,
      title: 'Dan coffee corners',
      meta: 'Choose a corner, date and cup count',
    },
    {
      code: 'PACKAGES' as const,
      title: 'Hospitality packages',
      meta: 'Tailor cups and drinks',
    },
    {
      code: 'SMALL_ORDER' as const,
      title: 'Small orders',
      meta: 'A short request for a smaller gathering',
    },
  ],
};

export type DanServicesPricedCornerId = 'espresso' | 'brew-bar' | 'signature';

export const DAN_SERVICES_CORNERS = [
  {
    id: 'espresso' as const,
    name: 'Espresso corner',
    size: '2×2 m',
    baristas: 1,
    setup: 'machine, grinder, one barista, hot and iced Dan drinks',
    detail: '2×2 m · machine, grinder, one barista, hot and iced Dan drinks',
    price: '1200.00',
    currencyCode: 'SAR' as const,
    illustrative: true as const,
    notice: HOSPITALITY_NOTICE,
    conceptNotice: CONCEPT_NOTICE,
  },
  {
    id: 'brew-bar' as const,
    name: 'Slow brew bar',
    size: '2×1.5 m',
    baristas: 1,
    setup: 'filter, one barista',
    detail: '2×1.5 m · filter, one barista',
    price: '900.00',
    currencyCode: 'SAR' as const,
    illustrative: true as const,
    notice: HOSPITALITY_NOTICE,
    conceptNotice: CONCEPT_NOTICE,
  },
  {
    id: 'signature' as const,
    name: 'Dan signature corner',
    size: '3×2 m',
    baristas: 2,
    setup: 'espresso and filter, two baristas',
    detail: '3×2 m · espresso and filter, two baristas',
    price: '2200.00',
    currencyCode: 'SAR' as const,
    illustrative: true as const,
    notice: HOSPITALITY_NOTICE,
    conceptNotice: CONCEPT_NOTICE,
  },
] as const;

export type DanServicesCornerChoiceId =
  | 'dan-booth'
  | 'custom'
  | 'espresso'
  | 'brew-bar'
  | 'signature';

export const DAN_SERVICES_CORNER_CHOICES = [
  {
    id: 'dan-booth' as const,
    name: 'Dan coffee booth',
    priced: false as const,
    price: null,
    currencyCode: null,
  },
  {
    id: 'custom' as const,
    name: 'Custom corner',
    priced: false as const,
    price: null,
    currencyCode: null,
  },
  {
    id: 'espresso' as const,
    name: 'Espresso corner',
    priced: true as const,
    price: '1200.00',
    currencyCode: 'SAR' as const,
  },
  {
    id: 'brew-bar' as const,
    name: 'Slow brew bar',
    priced: true as const,
    price: '900.00',
    currencyCode: 'SAR' as const,
  },
  {
    id: 'signature' as const,
    name: 'Dan signature corner',
    priced: true as const,
    price: '2200.00',
    currencyCode: 'SAR' as const,
  },
] as const;

export type DanServicesPackageId = 'gathering' | 'occasion' | 'celebration';

export const DAN_SERVICES_PACKAGES = [
  {
    id: 'gathering' as const,
    name: 'Dan gathering',
    cups: 50,
    hours: 2,
    baristas: 1,
    cornerId: 'brew-bar' as const,
    price: '950.00',
    currencyCode: 'SAR' as const,
    illustrative: true as const,
    notice: HOSPITALITY_NOTICE,
    conceptNotice: CONCEPT_NOTICE,
  },
  {
    id: 'occasion' as const,
    name: 'Dan occasion',
    cups: 100,
    hours: 3,
    baristas: 1,
    cornerId: 'espresso' as const,
    price: '1750.00',
    currencyCode: 'SAR' as const,
    illustrative: true as const,
    notice: HOSPITALITY_NOTICE,
    conceptNotice: CONCEPT_NOTICE,
  },
  {
    id: 'celebration' as const,
    name: 'Dan celebration',
    cups: 200,
    hours: 4,
    baristas: 2,
    cornerId: 'signature' as const,
    price: '2950.00',
    currencyCode: 'SAR' as const,
    illustrative: true as const,
    notice: HOSPITALITY_NOTICE,
    conceptNotice: CONCEPT_NOTICE,
  },
] as const;

export function findCropById(id: string) {
  return DAN_SERVICES_CROPS.find((c) => c.id === id) ?? null;
}

export function findCornerById(id: string) {
  return DAN_SERVICES_CORNERS.find((c) => c.id === id) ?? null;
}

export function findPackageById(id: string) {
  return DAN_SERVICES_PACKAGES.find((p) => p.id === id) ?? null;
}

export function isCornerChoiceId(id: string): id is DanServicesCornerChoiceId {
  return DAN_SERVICES_CORNER_CHOICES.some((c) => c.id === id);
}
