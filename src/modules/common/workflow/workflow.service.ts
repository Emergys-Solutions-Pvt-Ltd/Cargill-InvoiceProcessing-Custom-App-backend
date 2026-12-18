import { z } from 'zod';
import { HttpError } from '../../../core/http/http-error.js';
import type { AppModule } from '../apps/apps.models.js';
import type { InvoiceRow } from '../invoices/invoices.models.js';
import * as dal from './workflow.dal.js';
import type { ConfigEntity, EnginePayload, TransitionResult, WorkflowOption } from './workflow.models.js';
import type { transitionBody, transitionPayloadSchema } from './workflow.schemas.js';

// ---- The server does not decide whether a move is allowed: app.usp_invoice_transition does (role, team, status,
// guards, version). This layer only identifies the caller (JWT), addresses the invoice and passes the request on. ----

/** The application whose configuration the route's module belongs to. */
export const appOf = (appModule: AppModule) => appModule.applicationCode;

// ---- Configuration (admin) ----

export const getWorkflowSettings = (m: AppModule) => dal.getSettings(appOf(m));
export const listTeams = (m: AppModule, includeInactive: boolean) => dal.listTeams(appOf(m), includeInactive);
export const listProcesses = (m: AppModule, includeInactive: boolean) => dal.listProcesses(appOf(m), includeInactive);
/** Active processes / invoice types linked to the app as { id, name } (id = app processes id, as the invoice list's processId filter takes it). Any user of the app. */
export const toProcessOptions = (rows: { id: string; name: string; isActive: boolean }[]) =>
  rows.filter((r) => r.isActive).map((r) => ({ id: r.id, name: r.name }));
export const listProcessOptions = async (m: AppModule) => toProcessOptions(await dal.listProcesses(appOf(m), false));
export const listRoles = (m: AppModule, includeInactive: boolean) => dal.listRoles(appOf(m), includeInactive);
export const listStates = (m: AppModule, kind: string | null, includeInactive: boolean) => dal.listStates(appOf(m), kind, includeInactive);
export const listTransitions = (m: AppModule, filter: Record<string, unknown>, page: number, limit: number) =>
  dal.listTransitions(appOf(m), filter, page, limit);
export const listFieldAccessRules = (m: AppModule, filter: Record<string, unknown>, page: number, limit: number) =>
  dal.listFieldAccessRules(appOf(m), filter, page, limit);
export const listMembers = (m: AppModule, filter: { teamId?: string; roleCode?: string; search?: string }, page: number, limit: number) =>
  dal.listMembers(m.moduleId, filter, page, limit);
export const addMember = (m: AppModule, member: { name: string; email: string; alias?: string; team: string }) => dal.addMember(m.moduleId, member);
export const removeMember = async (m: AppModule, id: string) => {
  if ((await dal.removeMember(m.moduleId, id)) === 0) throw HttpError.notFound('Member not found.');
};
export const listConfigAudit = (m: AppModule, page: number, limit: number) => dal.listConfigAudit(appOf(m), page, limit);

export const saveTeam = (m: AppModule, body: Record<string, unknown>, userId: string) => dal.saveTeam(appOf(m), body, userId);
export const linkProcess = (m: AppModule, processId: string, sortOrder: number, userId: string) =>
  dal.saveProcess(appOf(m), processId, sortOrder, userId);
export const saveRole = (m: AppModule, body: Record<string, unknown>, userId: string) => dal.saveRole(appOf(m), body, userId);
export const saveState = (m: AppModule, body: Record<string, unknown>, userId: string) => dal.saveState(appOf(m), body, userId);
export const saveTransition = (m: AppModule, body: Record<string, unknown>, userId: string) => dal.saveTransition(appOf(m), body, userId);
export const saveFieldAccessRule = (m: AppModule, body: Record<string, unknown>, userId: string) =>
  dal.saveFieldAccessRule(appOf(m), body, userId);
export const setConfigActive = (m: AppModule, entity: ConfigEntity, id: string, isActive: boolean, userId: string) =>
  dal.setConfigActive(appOf(m), entity, id, isActive, userId);

// ---- Engine ----

const PAYLOAD_KEYS: Record<keyof z.infer<typeof transitionPayloadSchema>, string> = {
  comment: 'comment',
  codingComplete: 'coding_complete',
  skipApproval: 'skip_approval',
  poComplete: 'po_complete',
  allPosApproved: 'all_pos_approved',
  vipControlDone: 'vip_control_done',
  numeroDocumento: 'numero_documento',
  pendingReason: 'pending_reason',
  rejectReason: 'reject_reason',
  assignees: 'assignees',
};

/** camelCase payload -> the keys the engine reads (an allow-list: a key not named here is never sent). */
export const toEnginePayload = (payload: z.infer<typeof transitionPayloadSchema>): EnginePayload => {
  const out: EnginePayload = {};
  for (const [key, dbKey] of Object.entries(PAYLOAD_KEYS)) {
    const value = (payload as Record<string, unknown>)[key];
    if (value !== undefined) out[dbKey] = value;
  }
  return out;
};

/** What the signed-in user may do with the invoice now, and the version a move must quote. */
export const getInvoiceOptions = async (m: AppModule, invoice: InvoiceRow, userId: string) => ({
  status: invoice.status,
  rowVersion: invoice.rowVersion,
  options: await dal.getOptions(appOf(m), invoice.id, userId),
});

/** Moves the invoice. The database rejects (400 / 404 / 409) anything the user's role, team, status or the version does not allow. */
export const moveInvoice = (m: AppModule, invoice: InvoiceRow, userId: string, body: z.infer<typeof transitionBody>): Promise<TransitionResult> =>
  dal.runTransition(
    appOf(m),
    invoice.id,
    userId,
    { transitionId: body.transitionId ?? null, toStatus: body.toStatus ?? null },
    toEnginePayload(body.payload),
    body.expectedVersion,
  );

export const getInvoiceFieldAccess = (m: AppModule, invoice: InvoiceRow, userId: string, screen: string) =>
  dal.getFieldAccess(appOf(m), invoice.id, userId, screen);

export const getInvoiceStatusHistory = (m: AppModule, invoice: InvoiceRow) => dal.listStatusHistory(appOf(m), invoice.id);

export const setInvoiceAssignee = (m: AppModule, invoice: InvoiceRow, roleCode: string, assigneeUserId: string | null, actorId: string) =>
  dal.setAssignee(appOf(m), invoice.id, roleCode.toUpperCase(), assigneeUserId, actorId);

// ---- Deprecated routes, kept as thin shims over the engine (PATCH .../status, POST .../send-to-previous-team) ----

/** PATCH .../status: the engine, addressed by target status. Without expectedVersion the current one is quoted (no lost-update check). */
export const legacyChangeStatus = (m: AppModule, invoice: InvoiceRow, userId: string, status: string, expectedVersion?: number) =>
  dal.runTransition(appOf(m), invoice.id, userId, { transitionId: null, toStatus: status }, {}, expectedVersion ?? invoice.rowVersion);

/** The option for "send back to the previous team", if the user has exactly one. */
export const pickPreviousTeamOption = (options: WorkflowOption[]): WorkflowOption => {
  const matches = options.filter((o) => o.actionKind === 'PREVIOUS_TEAM' && !o.isCurrent);
  if (matches.length === 0) throw HttpError.badRequest('Sending this invoice back to the previous team is not allowed for you in its current status');
  if (matches.length > 1) throw HttpError.badRequest('More than one previous-team move is possible; use POST .../transitions with a transitionId');
  return matches[0];
};

export const legacySendToPreviousTeam = async (m: AppModule, invoice: InvoiceRow, userId: string) => {
  const option = pickPreviousTeamOption(await dal.getOptions(appOf(m), invoice.id, userId));
  const result = await dal.runTransition(appOf(m), invoice.id, userId, { transitionId: option.transitionId, toStatus: null }, {}, invoice.rowVersion);
  return { result, team: result.teamId === null ? null : { id: result.teamId, name: option.nextTeamName } };
};
