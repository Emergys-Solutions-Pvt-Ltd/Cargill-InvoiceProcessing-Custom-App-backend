/** API names of the Settings > Configuration lists (rows of app.master_data_entities). */
export const MASTER_DATA_ENTITIES = [
  'countries',
  'states',
  'cities',
  'business-units',
  'teams',
  'statuses',
  'processes',
  'erp-systems',
  'currencies',
  // read-only parent of teams and statuses (LATAM_V2 keeps them per application)
  'applications',
] as const;

/** Lists of the old schema that LATAM_V2 has no table for: their routes answer 501 "not implemented yet". */
export const MASTER_DATA_NOT_IMPLEMENTED: Partial<Record<MasterDataEntity, string>> = {
  states: 'States',
  cities: 'Cities',
  processes: 'Processes',
};

export type MasterDataEntity = (typeof MASTER_DATA_ENTITIES)[number];

export const STATUS_COLORS = ['warning', 'info', 'success', 'danger', 'neutral'] as const;

export interface MasterDataEntityDef {
  entity: MasterDataEntity;
  label: string;
  parentEntity: MasterDataEntity | null;
  codeRequired: boolean;
  hasColor: boolean;
}

export interface MasterDataItem {
  id: string;
  code: string | null;
  name: string;
  description: string | null;
  parentId: string | null;
  parentName: string | null;
  color: string | null;
  sortOrder: number;
  isActive: boolean;
  updatedAt: Date | null;
}

export interface MasterDataOption {
  id: string;
  code: string | null;
  name: string;
  parentId: string | null;
  color: string | null;
}

export interface MasterDataFilters {
  search: string;
  parentId?: string;
  includeInactive: boolean;
  page: number;
  limit: number;
}

export interface MasterDataInput {
  code?: string | null;
  name: string;
  description?: string | null;
  parentId?: string | null;
  color?: string | null;
  sortOrder?: number;
  isActive?: boolean;
}
