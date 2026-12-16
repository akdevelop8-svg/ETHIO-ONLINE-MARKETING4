import { PAYMENT_METHODS_DATA } from '../../constants/index.js';
import { defaultStorageAdapter } from '../persistence/index.js';

/**
 * Returns only EOM's three supported deposit methods. Legacy or malformed
 * records are ignored, and a method cannot be enabled without a valid
 * receiving number and account holder.
 */
export const getConfiguredPaymentMethods = () => {
  const saved = defaultStorageAdapter
    .getAll<any>('payment_methods')
    .find((item) => item.id === 'methods');
  const savedMethods = Array.isArray(saved?.methods) ? saved.methods : [];

  return PAYMENT_METHODS_DATA.map((base) => {
    const configured = savedMethods.find((method: any) => method?.id === base.id);
    if (!configured) {
      return {
        ...base,
        enabled: Boolean(
          base.enabled &&
          /^[0-9+()\\s-]{6,40}$/.test(base.accountNumber) &&
          base.accountName
        )
      };
    }

    const accountNumber = String(configured.accountNumber ?? base.accountNumber).trim().slice(0, 40);
    const accountName = String(configured.accountName ?? base.accountName).trim().slice(0, 100);
    const name = String(configured.name ?? base.name).trim().slice(0, 80) || base.name;
    const description = String(configured.description ?? base.description).trim().slice(0, 140) || base.description;
    const hasValidDestination =
      /^[0-9+()\\s-]{6,40}$/.test(accountNumber) &&
      accountName.length > 0;

    return {
      ...base,
      name,
      description,
      accountNumber,
      accountName,
      enabled: configured.enabled === true && hasValidDestination
    };
  });
};
