import { CrmClient } from '../clients/CrmClient.js';
import { ErpClient } from '../clients/ErpClient.js';
import type { CrmRecord, ErpRecord } from '../types/index.js';

export interface FetchedData {
  crm: CrmRecord[];
  erp: ErpRecord[];
  crm_fetched: number;
  erp_fetched: number;
}

export class DataFetchService {
  constructor(
    private readonly crmClient = new CrmClient(),
    private readonly erpClient = new ErpClient(),
  ) {}

  async fetchAll(): Promise<FetchedData> {
    const [crm, erp] = await Promise.all([
      this.crmClient.fetchAll(),
      this.erpClient.fetchAll(),
    ]);

    return {
      crm,
      erp,
      crm_fetched: crm.length,
      erp_fetched: erp.length,
    };
  }
}
