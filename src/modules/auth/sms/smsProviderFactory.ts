import { isOtpDevResponseEnabled } from '../otp/config';
import type { SmsProvider } from './SmsProvider';
import { NoopSmsProvider } from './noopSmsProvider';
import { ProductionSmsProviderGate } from './productionSmsProviderGate';

let devNoopInstance: NoopSmsProvider | undefined;
let productionGateInstance: ProductionSmsProviderGate | undefined;

export function getSmsProviderForOtpRequest(): SmsProvider {
  if (process.env.NODE_ENV !== 'production') {
    if (isOtpDevResponseEnabled()) {
      devNoopInstance ??= new NoopSmsProvider();
      return devNoopInstance;
    }
  }

  if (process.env.NODE_ENV === 'production') {
    productionGateInstance ??= new ProductionSmsProviderGate();
    return productionGateInstance;
  }

  productionGateInstance ??= new ProductionSmsProviderGate();
  return productionGateInstance;
}

/** Test hook: reset cached provider instances. */
export function resetSmsProviderCacheForTests(): void {
  devNoopInstance = undefined;
  productionGateInstance = undefined;
}
