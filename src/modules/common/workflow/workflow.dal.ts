import {
  callFunction,
  callFunctionSingle,
  callFunctionSingleAs,
  toDate,
  toPageMeta,
  type DbDate,
  type PageColumns,
} from '../../../core/db/procedures.js';
import type {
  AppMember,
  ApplicationProcess,
  ApplicationTeam,
  ConfigAuditEntry,
  ConfigEntity,
  EnginePayload,
  FieldAccessEntry,
  FieldAccessRule,
  Paged,
  StatusHistoryEntry,
  TransitionResult,
  WorkflowOption,
  WorkflowRole,
  WorkflowSettings,
  WorkflowState,
  WorkflowTransition,
} from './workflow.models.js';

// ---- Data access: app.usp_workflow_* / usp_application_* / usp_field_access_* / usp_invoice_transition ----
// p_app is the application code (the functions also accept a module slug). All rules live in the database.

// ---- Function result shapes (app.udt_*_result, snake_case) ----

interface SettingsResult {
  application_code: string;
  access_version: number;
  always_offer_current_status: boolean;
}

interface ApplicationTeamResult {
  id: string;
  team_id: string;
  team_code: string | null;
  team_name: string;
  team_type: string;
  sort_order: number;
  is_active: boolean;
}

interface ProcessResult {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

interface RoleResult {
  id: string;
  code: string;
  name: string;
  role_kind: string;
  team_id: string | null;
  team_name: string | null;
  assignee_source: string | null;
  precedence: number;
  inherits_owner_team_rules: boolean;
  is_active: boolean;
}

interface StateResult {
  id: string;
  status_code: string;
  name: string;
  kind: string;
  is_initial: boolean;
  is_closed: boolean;
  default_owner_team_id: string | null;
  default_owner_team_name: string | null;
  color: string | null;
  sort_order: number;
  is_active: boolean;
}

interface TransitionRow {
  id: string;
  actor_role_id: string;
  actor_role_code: string;
  from_state_id: string | null;
  from_status: string | null;
  process_id: string | null;
  process_name: string | null;
  path: string | null;
  country_id: string | null;
  owner_team_id: string | null;
  owner_team_name: string | null;
  action_kind: string;
  to_state_id: string;
  to_status: string;
  to_stage_id: string | null;
  to_stage: string | null;
  guard_codes: string[] | null;
  next_owner_team_id: string | null;
  next_owner_team_name: string | null;
  requires_assignee_role_id: string | null;
  clears_assignee_role_ids: string[] | null;
  set_flags: Record<string, unknown> | null;
  sort_order: number;
  source_ref: string | null;
  notes: string | null;
  is_active: boolean;
  reopens_closed: boolean | null;
}

interface FieldAccessRuleRow {
  id: string;
  screen: string;
  field_key: string;
  role_id: string | null;
  role_code: string | null;
  state_id: string | null;
  status_code: string | null;
  access: string;
  condition: Record<string, unknown> | null;
  source: string | null;
  source_note: string | null;
  is_provisional: boolean | null;
  source_ref: string | null;
  is_active: boolean;
}

/** The list functions return one jsonb column (the udt_*_result as JSON) beside the paging columns. */
interface TransitionListResult extends PageColumns {
  transition: TransitionRow;
}
interface FieldAccessListResult extends PageColumns {
  rule: FieldAccessRuleRow;
}

interface ConfigAuditResult extends PageColumns {
  id: string;
  table_name: string;
  row_id: string;
  action: string;
  old_row: Record<string, unknown> | null;
  new_row: Record<string, unknown> | null;
  actor_user_id: string | null;
  actor_name: string | null;
  created_at: DbDate;
}

interface OptionResult {
  transition_id: string;
  action_kind: string;
  acting_role_code: string;
  to_status: string;
  to_status_name: string;
  to_stage: string | null;
  next_team_id: string | null;
  next_team_name: string | null;
  guard_codes: string[] | null;
  requires_assignee_role_code: string | null;
  is_current: boolean;
}

interface TransitionOutcomeResult {
  invoice_id: string;
  invoice_code: string;
  status: string;
  stage: string | null;
  team_id: string | null;
  assigned_user_id: string | null;
  row_version: number;
  history_id: string | null;
}

interface StatusHistoryResult {
  id: string;
  from_status: string | null;
  to_status: string;
  from_stage: string | null;
  to_stage: string | null;
  from_team_id: string | null;
  from_team_name: string | null;
  to_team_id: string | null;
  to_team_name: string | null;
  transition_id: string | null;
  action_kind: string | null;
  acting_role: string | null;
  actor_user_id: string | null;
  actor_name: string | null;
  comment: string | null;
  created_at: DbDate;
}

// ---- Mappers (snake_case -> camelCase) ----

export const toSettings = (r: SettingsResult): WorkflowSettings => ({
  applicationCode: r.application_code,
  accessVersion: Number(r.access_version),
  alwaysOfferCurrentStatus: r.always_offer_current_status,
});

export const toApplicationTeam = (r: ApplicationTeamResult): ApplicationTeam => ({
  id: r.id,
  teamId: r.team_id,
  teamCode: r.team_code,
  teamName: r.team_name,
  teamType: r.team_type,
  sortOrder: r.sort_order,
  isActive: r.is_active,
});

export const toProcess = (r: ProcessResult): ApplicationProcess => ({ id: r.id, code: r.code, name: r.name, isActive: r.is_active });

export const toRole = (r: RoleResult): WorkflowRole => ({
  id: r.id,
  code: r.code,
  name: r.name,
  roleKind: r.role_kind,
  teamId: r.team_id,
  teamName: r.team_name,
  assigneeSource: r.assignee_source,
  precedence: r.precedence,
  inheritsOwnerTeamRules: r.inherits_owner_team_rules,
  isActive: r.is_active,
});

export const toState = (r: StateResult): WorkflowState => ({
  id: r.id,
  statusCode: r.status_code,
  name: r.name,
  kind: r.kind,
  isInitial: r.is_initial,
  isClosed: r.is_closed,
  defaultOwnerTeamId: r.default_owner_team_id,
  defaultOwnerTeamName: r.default_owner_team_name,
  color: r.color,
  sortOrder: r.sort_order,
  isActive: r.is_active,
});

export const toTransition = (r: TransitionRow): WorkflowTransition => ({
  id: r.id,
  actorRoleId: r.actor_role_id,
  actorRoleCode: r.actor_role_code,
  fromStateId: r.from_state_id,
  fromStatus: r.from_status,
  processId: r.process_id,
  processName: r.process_name,
  path: r.path,
  countryId: r.country_id,
  ownerTeamId: r.owner_team_id,
  ownerTeamName: r.owner_team_name,
  actionKind: r.action_kind,
  toStateId: r.to_state_id,
  toStatus: r.to_status,
  toStageId: r.to_stage_id,
  toStage: r.to_stage,
  guardCodes: r.guard_codes ?? [],
  nextOwnerTeamId: r.next_owner_team_id,
  nextOwnerTeamName: r.next_owner_team_name,
  requiresAssigneeRoleId: r.requires_assignee_role_id,
  clearsAssigneeRoleIds: r.clears_assignee_role_ids ?? [],
  setFlags: r.set_flags,
  sortOrder: r.sort_order,
  sourceRef: r.source_ref,
  notes: r.notes,
  reopensClosed: r.reopens_closed ?? false,
  isActive: r.is_active,
});

export const toFieldAccessRule = (r: FieldAccessRuleRow): FieldAccessRule => ({
  id: r.id,
  screen: r.screen,
  fieldKey: r.field_key,
  roleId: r.role_id,
  roleCode: r.role_code,
  stateId: r.state_id,
  statusCode: r.status_code,
  access: r.access,
  condition: r.condition ?? null,
  source: r.source ?? null,
  sourceNote: r.source_note ?? null,
  isProvisional: r.is_provisional ?? false,
  sourceRef: r.source_ref,
  isActive: r.is_active,
});

export const toAuditEntry = (r: ConfigAuditResult): ConfigAuditEntry => ({
  id: r.id,
  tableName: r.table_name,
  rowId: r.row_id,
  action: r.action,
  oldRow: r.old_row,
  newRow: r.new_row,
  actorUserId: r.actor_user_id,
  actorName: r.actor_name,
  createdAt: toDate(r.created_at)!,
});

export const toOption = (r: OptionResult): WorkflowOption => ({
  transitionId: r.transition_id,
  actionKind: r.action_kind,
  actingRole: r.acting_role_code,
  toStatus: r.to_status,
  toStatusName: r.to_status_name,
  toStage: r.to_stage,
  nextTeamId: r.next_team_id,
  nextTeamName: r.next_team_name,
  guardCodes: r.guard_codes ?? [],
  requiresAssigneeRole: r.requires_assignee_role_code,
  isCurrent: r.is_current,
});

export const toTransitionResult = (r: TransitionOutcomeResult): TransitionResult => ({
  invoiceId: r.invoice_id,
  invoiceCode: r.invoice_code,
  status: r.status,
  workflowStage: r.stage,
  teamId: r.team_id,
  assignedUserId: r.assigned_user_id,
  rowVersion: r.row_version,
  historyId: r.history_id,
});

export const toFieldAccessEntry = (r: { field_key: string; access: string; is_default?: boolean | null }): FieldAccessEntry => ({
  fieldKey: r.field_key,
  access: r.access,
  isDefault: r.is_default ?? false,
});

export const toHistoryEntry = (r: StatusHistoryResult): StatusHistoryEntry => ({
  id: r.id,
  fromStatus: r.from_status,
  toStatus: r.to_status,
  fromStage: r.from_stage,
  toStage: r.to_stage,
  fromTeam: r.from_team_id === null ? null : { id: r.from_team_id, name: r.from_team_name },
  toTeam: r.to_team_id === null ? null : { id: r.to_team_id, name: r.to_team_name },
  transitionId: r.transition_id,
  actionKind: r.action_kind,
  actingRole: r.acting_role,
  actor: r.actor_user_id === null ? null : { id: r.actor_user_id, name: r.actor_name },
  comment: r.comment,
  createdAt: toDate(r.created_at)!,
});

/** camelCase save body -> the udt_*_input jsonb (snake_case keys; keys left undefined are omitted so the stored value is kept). */
export const toSaveJson = (body: Record<string, unknown>): string => {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (value === undefined) continue;
    out[key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)] = value;
  }
  return JSON.stringify(out);
};

const paged = <R extends PageColumns, T>(rows: R[], limit: number, map: (r: R) => T): Paged<T> => ({
  items: rows.map(map),
  ...toPageMeta(rows[0], limit),
});

// ---- Configuration reads ----

export const getSettings = async (app: string): Promise<WorkflowSettings> =>
  toSettings((await callFunction<SettingsResult>('usp_workflow_settings_get', { p_app: app }))[0]);

export const listTeams = async (app: string, includeInactive: boolean) =>
  (await callFunction<ApplicationTeamResult>('usp_application_team_list', { p_app: app, p_include_inactive: includeInactive })).map(toApplicationTeam);

export const listProcesses = async (app: string, includeInactive: boolean) =>
  (await callFunction<ProcessResult>('usp_application_process_list', { p_app: app, p_include_inactive: includeInactive })).map(toProcess);

export const listRoles = async (app: string, includeInactive: boolean) =>
  (await callFunction<RoleResult>('usp_workflow_role_list', { p_app: app, p_include_inactive: includeInactive })).map(toRole);

export const listStates = async (app: string, kind: string | null, includeInactive: boolean) =>
  (await callFunction<StateResult>('usp_workflow_state_list', { p_app: app, p_kind: kind, p_include_inactive: includeInactive })).map(toState);

export const listTransitions = async (app: string, filter: Record<string, unknown>, page: number, limit: number) =>
  paged(
    await callFunction<TransitionListResult>('usp_workflow_transition_list', {
      p_app: app,
      p_filter: toSaveJson(filter),
      p_page: page,
      p_page_size: limit,
    }),
    limit,
    (r) => toTransition(r.transition),
  );

export const listFieldAccessRules = async (app: string, filter: Record<string, unknown>, page: number, limit: number) =>
  paged(
    await callFunction<FieldAccessListResult>('usp_field_access_rule_list', {
      p_app: app,
      p_filter: toSaveJson(filter),
      p_page: page,
      p_page_size: limit,
    }),
    limit,
    (r) => toFieldAccessRule(r.rule),
  );

export const listConfigAudit = async (app: string, page: number, limit: number) =>
  paged(await callFunction<ConfigAuditResult>('usp_workflow_config_audit_list', { p_app: app, p_page: page, p_page_size: limit }), limit, toAuditEntry);

// ---- Configuration writes (acting user = the signed-in admin). Errors: CA400 / CA404 / CA409 from the function ----

export const saveTeam = async (app: string, body: Record<string, unknown>, userId: string) =>
  toApplicationTeam(await callFunctionSingleAs<ApplicationTeamResult>(userId, 'usp_application_team_save', { p_app: app, p_team: toSaveJson(body), p_user_id: userId }));

/** Links (or re-activates) a process / invoice type of the application. */
export const saveProcess = async (app: string, processId: string, sortOrder: number, userId: string) =>
  toProcess(
    await callFunctionSingleAs<ProcessResult>(userId, 'usp_application_process_save', {
      p_app: app,
      p_process_id: processId,
      p_sort_order: sortOrder,
      p_user_id: userId,
    }),
  );

export const saveRole = async (app: string, body: Record<string, unknown>, userId: string) =>
  toRole(await callFunctionSingleAs<RoleResult>(userId, 'usp_workflow_role_save', { p_app: app, p_role: toSaveJson(body), p_user_id: userId }));

export const saveState = async (app: string, body: Record<string, unknown>, userId: string) =>
  toState(await callFunctionSingleAs<StateResult>(userId, 'usp_workflow_state_save', { p_app: app, p_state: toSaveJson(body), p_user_id: userId }));

export const saveTransition = async (app: string, body: Record<string, unknown>, userId: string) =>
  toTransition(
    await callFunctionSingleAs<TransitionRow>(userId, 'usp_workflow_transition_save', { p_app: app, p_transition: toSaveJson(body), p_user_id: userId }),
  );

export const saveFieldAccessRule = async (app: string, body: Record<string, unknown>, userId: string) =>
  toFieldAccessRule(
    await callFunctionSingleAs<FieldAccessRuleRow>(userId, 'usp_field_access_rule_save', { p_app: app, p_rule: toSaveJson(body), p_user_id: userId }),
  );

/** Soft delete / re-activate one configuration row. Raises CA404 when the id is not in this application. */
export const setConfigActive = async (app: string, entity: ConfigEntity, id: string, isActive: boolean, userId: string) => {
  await callFunctionSingleAs(userId, 'usp_workflow_config_set_active', {
    p_app: app,
    p_entity: entity,
    p_id: id,
    p_is_active: isActive,
    p_user_id: userId,
  });
};

// ---- Engine ----

export const getOptions = async (app: string, invoiceId: string, userId: string) =>
  (await callFunction<OptionResult>('usp_workflow_options_get', { p_app: app, p_invoice_id: invoiceId, p_user_id: userId })).map(toOption);

/**
 * The only way to move an invoice. Raises CA400 (not allowed / guard or assignee missing / ambiguous),
 * CA404 (application, invoice or user not found), CA409 (the invoice changed since expectedVersion).
 */
export const runTransition = async (
  app: string,
  invoiceId: string,
  userId: string,
  target: { transitionId: string | null; toStatus: string | null },
  payload: EnginePayload,
  expectedVersion: number,
) =>
  toTransitionResult(
    await callFunctionSingleAs<TransitionOutcomeResult>(userId, 'usp_invoice_transition', {
      p_app: app,
      p_invoice_id: invoiceId,
      p_transition_id: target.transitionId,
      p_to_status: target.toStatus,
      p_user_id: userId,
      p_payload: JSON.stringify(payload),
      p_expected_version: expectedVersion,
    }),
  );

export const getFieldAccess = async (app: string, invoiceId: string, userId: string, screen: string) =>
  (await callFunction<{ field_key: string; access: string; is_default: boolean }>('usp_field_access_get', {
    p_app: app,
    p_invoice_id: invoiceId,
    p_user_id: userId,
    p_screen: screen,
  })).map(toFieldAccessEntry);

export const listStatusHistory = async (app: string, invoiceId: string) =>
  (await callFunction<StatusHistoryResult>('usp_invoice_status_history_list', { p_app: app, p_invoice_id: invoiceId })).map(toHistoryEntry);

/** Sets (userId) or clears (null) the invoice's user for an ASSIGNEE role. Raises CA400 (not an assignee role), CA404. */
export const setAssignee = async (app: string, invoiceId: string, roleCode: string, assigneeUserId: string | null, actorId: string) => {
  await callFunctionSingleAs(actorId, 'usp_invoice_assignee_set', {
    p_app: app,
    p_invoice_id: invoiceId,
    p_role_code: roleCode,
    p_assignee_user_id: assigneeUserId,
    p_user_id: actorId,
  });
};

// ---- Members (team links of the application's users) ----

// app.udt_app_member_list_result
interface MemberResult extends PageColumns {
  id: string;
  user_id: string | null;
  name: string;
  email: string;
  alias: string | null;
  team_id: string;
  team: string;
  role_codes: string[] | null;
  role_names: string[] | null;
  created_at: DbDate;
}

const toMember = (r: MemberResult): AppMember => ({
  id: r.id,
  userId: r.user_id,
  name: r.name,
  email: r.email,
  alias: r.alias,
  teamId: r.team_id,
  team: r.team,
  roleCodes: r.role_codes ?? [],
  roleNames: r.role_names ?? [],
  createdAt: toDate(r.created_at)!,
});

export const toAppMember = toMember;

export const listMembers = async (moduleId: string, filter: { teamId?: string; roleCode?: string; search?: string }, page: number, limit: number) =>
  paged(
    await callFunction<MemberResult>('usp_app_member_list', {
      p_module_id: moduleId,
      p_team_id: filter.teamId ?? null,
      p_role_code: filter.roleCode ?? null,
      p_search: filter.search ?? null,
      p_page: page,
      p_page_size: limit,
    }),
    limit,
    toMember,
  );

/** Raises CA400 (unknown team) / CA409 (the user is already in that team). Returns the new team link. */
export const addMember = async (moduleId: string, m: { name: string; email: string; alias?: string; team: string }) =>
  callFunctionSingle<{ id: string; name: string; email: string; alias: string; team: string }>('usp_team_member_add', {
    p_module_id: moduleId,
    p_name: m.name,
    p_email: m.email,
    p_alias: m.alias ?? null,
    p_team: m.team,
  });

/** Ids of another module are ignored; returns the number of links removed. */
export const removeMember = async (moduleId: string, id: string): Promise<number> =>
  (await callFunctionSingle<{ rows_affected: number }>('usp_team_member_remove', { p_module_id: moduleId, p_member_ids: [id] })).rows_affected;
