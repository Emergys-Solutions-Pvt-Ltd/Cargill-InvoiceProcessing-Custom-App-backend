import { z } from 'zod';

// ---- Request validation. Only shapes and sizes are checked here; whether a value is allowed is decided by the database. ----

const optionalPaging = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
};

const uuid = z.uuid();
const nullableUuid = z.uuid().nullable();
const bool = z.stringbool();

export const idParam = z.object({ id: uuid });
export const roleCodeParam = z.object({ roleCode: z.string().trim().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/, 'Invalid role code') });

export const includeInactiveQuery = z.object({ includeInactive: bool.default(false) });
export const stateListQuery = z.object({
  includeInactive: bool.default(false),
  kind: z.enum(['STATUS', 'STAGE']).optional(),
});
export const auditQuery = z.object(optionalPaging);

// ---- Members: the database accepts a page size of 1-100 only ----
export const memberListQuery = z.object({
  teamId: uuid.optional(),
  roleCode: z.string().trim().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/, 'Invalid role code').optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
/** The team is given by NAME (as GET /members returns it in `team`); a user may be added to several teams, one call per team. */
export const memberCreateBody = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.email().max(255).transform((e) => e.toLowerCase()),
  alias: z.string().trim().max(100).optional(),
  team: z.string().trim().min(1).max(150),
});

// ---- Configuration bodies: create = full, update = partial (keys left out keep their stored value) ----

const TEAM_TYPES = ['WORK', 'APPROVER', 'EXCEPTION', 'SUPER_USER', 'READ_ONLY'] as const;
export const teamCreateBody = z.object({
  teamId: uuid,
  teamType: z.enum(TEAM_TYPES),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  isActive: z.boolean().optional(),
});
export const teamUpdateBody = teamCreateBody.partial().refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' });

export const processActiveBody = z.object({ isActive: z.boolean() });
export const processLinkBody = z.object({ processId: uuid, sortOrder: z.number().int().min(0).max(10000).default(0) });

const ROLE_KINDS = ['TEAM', 'ASSIGNEE', 'SUPER_USER', 'ANY_USER', 'SYSTEM'] as const;
export const roleCreateBody = z.object({
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(150),
  roleKind: z.enum(ROLE_KINDS),
  teamId: nullableUuid.optional(),
  assigneeSource: z.string().trim().max(20).nullable().optional(),
  precedence: z.number().int().min(0).max(100000).optional(),
  inheritsOwnerTeamRules: z.boolean().optional(),
  isActive: z.boolean().optional(),
});
export const roleUpdateBody = roleCreateBody.partial().refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' });

export const stateCreateBody = z.object({
  statusCode: z.string().trim().min(1).max(60),
  kind: z.enum(['STATUS', 'STAGE']),
  isInitial: z.boolean().optional(),
  isClosed: z.boolean().optional(),
  defaultOwnerTeamId: nullableUuid.optional(),
  color: z.string().trim().max(20).nullable().optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
  isActive: z.boolean().optional(),
});
export const stateUpdateBody = stateCreateBody.partial().refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' });

const ACTION_KINDS = ['STATUS_CHANGE', 'APPROVE', 'REJECT', 'RETURN', 'PREVIOUS_TEAM', 'SYSTEM'] as const;
export const transitionCreateBody = z.object({
  actorRoleId: uuid,
  fromStateId: nullableUuid.optional(),
  processId: nullableUuid.optional(),
  path: z.enum(['NORMAL', 'TURN_DOWN']).nullable().optional(),
  countryId: nullableUuid.optional(),
  ownerTeamId: nullableUuid.optional(),
  actionKind: z.enum(ACTION_KINDS),
  toStateId: uuid,
  toStageId: nullableUuid.optional(),
  guardCodes: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  nextOwnerTeamId: nullableUuid.optional(),
  requiresAssigneeRoleId: nullableUuid.optional(),
  clearsAssigneeRoleIds: z.array(uuid).max(20).optional(),
  setFlags: z.record(z.string().max(60), z.unknown()).nullable().optional(),
  sortOrder: z.number().int().min(0).max(100000).optional(),
  sourceRef: z.string().trim().max(100).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  reopensClosed: z.boolean().optional(),
  isActive: z.boolean().optional(),
});
export const transitionUpdateBody = transitionCreateBody.partial().refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' });

export const transitionListQuery = z.object({
  actorRoleId: uuid.optional(),
  fromStateId: uuid.optional(),
  toStateId: uuid.optional(),
  processId: uuid.optional(),
  search: z.string().trim().max(100).optional(),
  includeInactive: bool.default(false),
  ...optionalPaging,
});

export const fieldAccessCreateBody = z.object({
  screen: z.string().trim().min(1).max(50),
  fieldKey: z.string().trim().min(1).max(100),
  roleId: nullableUuid.optional(),
  stateId: nullableUuid.optional(),
  access: z.enum(['EDITABLE', 'READ_ONLY', 'HIDDEN', 'REQUIRED']),
  /** Keys are checked loosely here (an object, or null = always); the database validates keys and values. */
  condition: z.record(z.string(), z.unknown()).nullable().optional(),
  source: z.string().trim().min(1).max(20).optional(),
  sourceNote: z.string().trim().max(1000).nullable().optional(),
  isProvisional: z.boolean().optional(),
  sourceRef: z.string().trim().max(100).nullable().optional(),
  isActive: z.boolean().optional(),
});
export const fieldAccessUpdateBody = fieldAccessCreateBody.partial().refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' });

export const fieldAccessListQuery = z.object({
  screen: z.string().trim().max(50).optional(),
  fieldKey: z.string().trim().max(100).optional(),
  roleId: uuid.optional(),
  stateId: uuid.optional(),
  source: z.string().trim().max(20).optional(),
  isProvisional: bool.optional(),
  includeInactive: bool.default(false),
  ...optionalPaging,
});

// ---- Engine ----

/**
 * What a move may carry. Strict: unknown keys are rejected, so nothing reaches the engine that the
 * database does not know. Values are only type-checked here; the engine decides which are required.
 */
export const transitionPayloadSchema = z
  .object({
    comment: z.string().trim().max(2000).optional(),
    codingComplete: z.boolean().optional(),
    skipApproval: z.boolean().optional(),
    poComplete: z.boolean().optional(),
    allPosApproved: z.boolean().optional(),
    vipControlDone: z.boolean().optional(),
    numeroDocumento: z.string().trim().max(60).optional(),
    pendingReason: z.string().trim().max(200).optional(),
    rejectReason: z.string().trim().max(200).optional(),
    assignees: z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/), uuid).optional(),
  })
  .strict();

export const transitionBody = z
  .object({
    transitionId: uuid.optional(),
    toStatus: z.string().trim().min(1).max(60).optional(),
    expectedVersion: z.number().int().min(1),
    payload: transitionPayloadSchema.default({}),
  })
  .refine((b) => (b.transitionId === undefined) !== (b.toStatus === undefined), {
    message: 'Send either transitionId or toStatus',
    path: ['transitionId'],
  });

/** Deprecated PATCH /status body: expectedVersion is optional there (the server reads the current one). */
export const legacyStatusBody = z.object({
  status: z.string().trim().min(1).max(60),
  expectedVersion: z.number().int().min(1).optional(),
});

export const fieldAccessQuery = z.object({ screen: z.string().trim().min(1).max(50).default('invoice_details') });

export const assigneeBody = z.object({ userId: uuid.nullable() });
