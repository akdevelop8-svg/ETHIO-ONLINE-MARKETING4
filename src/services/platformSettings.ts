import { PLATFORM_FEE_PERCENTAGE } from '../constants/index.js';
import { defaultStorageAdapter } from './persistence/index.js';

interface CommissionSettingRecord {
  id: string;
  percentage: number;
  updatedAt: string;
  updatedBy?: string;
}

const COLLECTION = 'emnet_platform_settings_v1';
const SETTING_ID = 'commission-rate';
const MAX_COMMISSION_PERCENTAGE = 50;

class PlatformSettingsService {
  public getCommissionRate(): number {
    const saved = defaultStorageAdapter.getAll<CommissionSettingRecord>(COLLECTION)
      .find((item) => item.id === SETTING_ID);
    const rate = Number(saved?.percentage);
    if (Number.isFinite(rate) && rate >= 0 && rate <= MAX_COMMISSION_PERCENTAGE) {
      return rate;
    }
    return PLATFORM_FEE_PERCENTAGE;
  }

  public setCommissionRate(percentage: number, adminId: string): CommissionSettingRecord {
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > MAX_COMMISSION_PERCENTAGE) {
      throw new Error('Commission must be a number between 0 and 50 percent.');
    }
    const record: CommissionSettingRecord = {
      id: SETTING_ID,
      percentage: Math.round(percentage * 100) / 100,
      updatedAt: new Date().toISOString(),
      updatedBy: adminId
    };
    defaultStorageAdapter.save(COLLECTION, record);
    return record;
  }
}

export const platformSettingsService = new PlatformSettingsService();
