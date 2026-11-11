import type { NotificationCategory } from './notificationCategories';
import { NotificationError } from './errors';

export type NotificationTemplateParams = Record<string, string>;

type LocalizedCopy = {
  title: string;
  body: string;
};

type TemplateDefinition = {
  en: LocalizedCopy;
  ar: LocalizedCopy;
};

const ORDER_TEMPLATES: Record<string, TemplateDefinition> = {
  'order.test': {
    en: {
      title: 'Dan Cafe',
      body: 'Test notification for order {{orderNumber}}.',
    },
    ar: {
      title: 'دان كافيه',
      body: 'إشعار تجريبي للطلب {{orderNumber}}.',
    },
  },
  'order.placed': {
    en: {
      title: 'Order received',
      body: 'We received your order #{{orderNumber}}. The branch will confirm shortly.',
    },
    ar: {
      title: 'تم استلام الطلب',
      body: 'استلمنا طلبك رقم {{orderNumber}}. سيقوم الفرع بالتأكيد قريبًا.',
    },
  },
  'order.branch_accepted': {
    en: {
      title: 'Order confirmed',
      body: 'Your order #{{orderNumber}} was accepted and is being prepared.',
    },
    ar: {
      title: 'تم تأكيد الطلب',
      body: 'تم قبول طلبك رقم {{orderNumber}} وجاري تجهيزه.',
    },
  },
  'order.branch_declined': {
    en: {
      title: 'Order declined',
      body: 'Sorry, the branch could not fulfill order #{{orderNumber}}.',
    },
    ar: {
      title: 'تم رفض الطلب',
      body: 'عذرًا، لم يتمكن الفرع من تنفيذ الطلب رقم {{orderNumber}}.',
    },
  },
  'order.preparing': {
    en: {
      title: 'Preparing your order',
      body: 'Your order #{{orderNumber}} is being prepared.',
    },
    ar: {
      title: 'جاري التحضير',
      body: 'طلبك رقم {{orderNumber}} قيد التحضير.',
    },
  },
  'order.ready': {
    en: {
      title: 'Ready for pickup',
      body: 'Order #{{orderNumber}} is ready. Head to the branch for pickup.',
    },
    ar: {
      title: 'جاهز للاستلام',
      body: 'طلبك رقم {{orderNumber}} جاهز. تفضل بزيارة الفرع للاستلام.',
    },
  },
  'order.completed': {
    en: {
      title: 'Order completed',
      body: 'Thanks! Order #{{orderNumber}} was picked up successfully.',
    },
    ar: {
      title: 'اكتمل الطلب',
      body: 'شكرًا لك! تم استلام الطلب رقم {{orderNumber}} بنجاح.',
    },
  },
  'order.cancelled': {
    en: {
      title: 'Order cancelled',
      body: 'Order #{{orderNumber}} has been cancelled.',
    },
    ar: {
      title: 'تم الإلغاء',
      body: 'تم إلغاء الطلب رقم {{orderNumber}}.',
    },
  },
  'order.branch_timeout': {
    en: {
      title: 'Order timed out',
      body: 'The branch did not respond in time. Order #{{orderNumber}} was cancelled.',
    },
    ar: {
      title: 'انتهت مهلة الطلب',
      body: 'لم يستجب الفرع في الوقت المحدد. تم إلغاء الطلب رقم {{orderNumber}}.',
    },
  },
};

const CATEGORY_TEMPLATES: Partial<Record<NotificationCategory, Record<string, TemplateDefinition>>> =
  {
    order_management: ORDER_TEMPLATES,
    system_alerts: {
      'system.test': {
        en: { title: 'Dan Cafe', body: 'System alert: {{message}}.' },
        ar: { title: 'دان كافيه', body: 'تنبيه نظام: {{message}}.' },
      },
    },
    loyalty_rewards: {
      'loyalty.test': {
        en: { title: 'Dan Cafe Rewards', body: 'You earned {{points}} points.' },
        ar: { title: 'مكافآت دان كافيه', body: 'لقد حصلت على {{points}} نقطة.' },
      },
    },
    promotions: {
      'promotion.test': {
        en: { title: 'Dan Cafe Offer', body: '{{message}}' },
        ar: { title: 'عرض دان كافيه', body: '{{message}}' },
      },
    },
    general_updates: {
      'general.test': {
        en: { title: 'Dan Cafe Update', body: '{{message}}' },
        ar: { title: 'تحديث دان كافيه', body: '{{message}}' },
      },
    },
  };

function interpolate(template: string, params: NotificationTemplateParams): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => params[key] ?? '');
}

export function renderNotificationTemplate(input: {
  category: NotificationCategory;
  event: string;
  locale: 'en' | 'ar';
  params?: NotificationTemplateParams;
}): LocalizedCopy {
  const params = input.params ?? {};
  const bucket = CATEGORY_TEMPLATES[input.category];
  const definition = bucket?.[input.event];
  if (!definition) {
    throw new NotificationError(
      'NOTIFICATION_TEMPLATE_NOT_FOUND',
      400,
      `No template for ${input.category}.${input.event}`,
    );
  }
  const copy = input.locale === 'ar' ? definition.ar : definition.en;
  return {
    title: interpolate(copy.title, params),
    body: interpolate(copy.body, params),
  };
}

export function renderBilingualTemplate(input: {
  category: NotificationCategory;
  event: string;
  params?: NotificationTemplateParams;
}): { titleEn: string; titleAr: string; bodyEn: string; bodyAr: string } {
  const en = renderNotificationTemplate({ ...input, locale: 'en' });
  const ar = renderNotificationTemplate({ ...input, locale: 'ar' });
  return {
    titleEn: en.title,
    titleAr: ar.title,
    bodyEn: en.body,
    bodyAr: ar.body,
  };
}
