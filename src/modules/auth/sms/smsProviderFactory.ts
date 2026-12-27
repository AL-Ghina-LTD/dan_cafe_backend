import { isOtpDevResponseEnabled } from '../otp/config';
import type { SmsProvider } from './SmsProvider';
import { NoopSmsProvider } from './noopSmsProvider';
import { ProductionSmsProviderGate } from './productionSmsProviderGate';
import {
  getSelectedSmsProvider,
  getTaqnyatOtpTemplates,
  getTaqnyatSender,
  getTaqnyatToken,
  isTaqnyatTemplateSendingEnabled,
  TAQNYAT_PROVIDER,
} from './smsConfig';
import { TaqnyatSmsProvider } from './taqnyatSmsProvider';

let devNoopInstance: NoopSmsProvider | undefined;
let productionGateInstance: ProductionSmsProviderGate | undefined;

/** Null when Taqnyat is not selected or its settings are incomplete. */
function createTaqnyatProvider(): TaqnyatSmsProvider | null {
  const token = getTaqnyatToken();
  if (getSelectedSmsProvider() !== TAQNYAT_PROVIDER || !token) {
    return null;
  }
  const sender = getTaqnyatSender();
  if (!isTaqnyatTemplateSendingEnabled()) {
    return new TaqnyatSmsProvider({ token, sender });
  }
  const templates = getTaqnyatOtpTemplates();
  return templates && new TaqnyatSmsProvider({ token, sender, templates });
}

/** True when an implemented provider is selected and fully configured. */
export function isSmsDeliveryConfigured(): boolean {
  return createTaqnyatProvider() !== null;
}

export function getSmsProviderForOtpRequest(): SmsProvider {
  if (isOtpDevResponseEnabled()) {
    devNoopInstance ??= new NoopSmsProvider();
    return devNoopInstance;
  }

  const taqnyat = createTaqnyatProvider();
  if (taqnyat) {
    return taqnyat;
  }

  productionGateInstance ??= new ProductionSmsProviderGate();
  return productionGateInstance;
}

/** Test hook: reset cached provider instances. */
export function resetSmsProviderCacheForTests(): void {
  devNoopInstance = undefined;
  productionGateInstance = undefined;
}
