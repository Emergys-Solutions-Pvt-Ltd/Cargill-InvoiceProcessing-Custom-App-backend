// Workflow configuration and status engine models (camelCase). The rules themselves live in the database
// (app.workflow_* tables, app.usp_invoice_transition); the backend only carries them.

export interface WorkflowSettings {
  applicationCode: string;
  /** Config cache key: changes whenever any workflow configuration row changes. */
  accessVersion: number;
  alwaysOfferCurrentStatus: boolean;
}

export interface ApplicationTeam {
  id: string;
  teamId: string;
  teamCode: string | null;
  teamName: string;
  teamType: string;
  sortOrder: number;
  isActive: boolean;
}

export interface ApplicationProcess {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

export interface WorkflowRole {
  id: string;
  code: string;
  name: string;
  roleKind: string;
  teamId: string | null;
  teamName: string | null;
  assigneeSource: string | null;
  precedence: number;
  inheritsOwnerTeamRules: boolean;
  isActive: boolean;
}

export interface WorkflowState {
  id: string;
  statusCode: string;
  name: string;
  kind: string;
  isInitial: boolean;
  isClosed: boolean;
  defaultOwnerTeamId: string | null;
  defaultOwnerTeamName: string | null;
  color: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface WorkflowTransition {
  id: string;
  actorRoleId: string;
  actorRoleCode: string;
  fromStateId: string | null;
  fromStatus: string | null;
  processId: string | null;
  processName: string | null;
  path: string | null;
  countryId: string | null;
  ownerTeamId: string | null;
  ownerTeamName: string | null;
  actionKind: string;
  toStateId: string;
  toStatus: string;
  toStageId: string | null;
  toStage: string | null;
  guardCodes: string[];
  nextOwnerTeamId: string | null;
  nextOwnerTeamName: string | null;
  requiresAssigneeRoleId: string | null;
  clearsAssigneeRoleIds: string[];
  setFlags: Record<string, unknown> | null;
  sortOrder: number;
  sourceRef: string | null;
  notes: string | null;
  /** The only exception to "a closed status is final": a rule that may start from a closed status (ROSPBU Super User reopen) */
  reopensClosed: boolean;
  isActive: boolean;
}

export interface FieldAccessRule {
  id: string;
  screen: string;
  fieldKey: string;
  roleId: string | null;
  roleCode: string | null;
  stateId: string | null;
  statusCode: string | null;
  /** EDITABLE | READ_ONLY | HIDDEN | REQUIRED (editable and must be filled) */
  access: string;
  /** When the rule applies (jsonb, keys AND-ed; NULL = always): process, status, ownerTeam, fieldSet, fieldEmpty, fieldIn, not. The database validates it. */
  condition: Record<string, unknown> | null;
  /** Where the rule came from (e.g. page_logic, admin) */
  source: string | null;
  sourceNote: string | null;
  /** Seeded from Salesforce page logic and not yet confirmed by the business */
  isProvisional: boolean;
  sourceRef: string | null;
  isActive: boolean;
}

export interface ConfigAuditEntry {
  id: string;
  tableName: string;
  rowId: string;
  action: string;
  oldRow: Record<string, unknown> | null;
  newRow: Record<string, unknown> | null;
  actorUserId: string | null;
  actorName: string | null;
  createdAt: Date;
}

export interface Paged<T> {
  items: T[];
  totalItems: number;
  totalPages: number;
  page: number;
  limit: number;
}

// ---- Engine ----

export interface WorkflowOption {
  transitionId: string;
  actionKind: string;
  actingRole: string;
  toStatus: string;
  toStatusName: string;
  toStage: string | null;
  nextTeamId: string | null;
  nextTeamName: string | null;
  guardCodes: string[];
  requiresAssigneeRole: string | null;
  isCurrent: boolean;
}

export interface TransitionResult {
  invoiceId: string;
  invoiceCode: string;
  status: string;
  workflowStage: string | null;
  teamId: string | null;
  assignedUserId: string | null;
  rowVersion: number;
  historyId: string | null;
}

export interface FieldAccessEntry {
  /** The database column name (snake_case), e.g. `invoice_date`; the frontend maps it via GP-field-map.csv */
  fieldKey: string;
  access: string;
  /** true = no rule matched this user / invoice: access is the screen default (HIDDEN for GP invoice_details, READ_ONLY elsewhere) */
  isDefault: boolean;
}

export interface StatusHistoryEntry {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  fromStage: string | null;
  toStage: string | null;
  fromTeam: { id: string; name: string | null } | null;
  toTeam: { id: string; name: string | null } | null;
  transitionId: string | null;
  actionKind: string | null;
  actingRole: string | null;
  actor: { id: string; name: string | null } | null;
  comment: string | null;
  createdAt: Date;
}

/** Payload the engine understands (keys already in the database's snake_case). */
export type EnginePayload = Record<string, unknown>;

/** One team link of a member of the application (a user in two teams has two rows). */
export interface AppMember {
  /** The team link (pass it to DELETE /members/:id) */
  id: string;
  userId: string | null;
  name: string;
  email: string;
  alias: string | null;
  teamId: string;
  team: string;
  /** Active TEAM / SUPER_USER workflow roles of the team (roles come from teams) */
  roleCodes: string[];
  roleNames: string[];
  createdAt: Date;
}

export type ConfigEntity = 'team' | 'process' | 'role' | 'state' | 'transition' | 'field_access';
