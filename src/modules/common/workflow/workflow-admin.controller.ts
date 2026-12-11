import { Router } from 'express';
import { requireAdmin } from '../../auth/auth.middleware.js';
import { parse } from '../../../core/http/validate.js';
import type { AppModule } from '../apps/apps.models.js';
import { toAuditDto, toPagedDto } from './workflow.mapper.js';
import {
  auditQuery,
  fieldAccessCreateBody,
  fieldAccessListQuery,
  fieldAccessUpdateBody,
  idParam,
  includeInactiveQuery,
  memberCreateBody,
  memberListQuery,
  processActiveBody,
  processLinkBody,
  roleCreateBody,
  roleUpdateBody,
  stateCreateBody,
  stateListQuery,
  stateUpdateBody,
  teamCreateBody,
  teamUpdateBody,
  transitionCreateBody,
  transitionListQuery,
  transitionUpdateBody,
} from './workflow.schemas.js';
import * as service from './workflow.service.js';

// REST controller - mounted at /api/apps/:appId/workflow (requireAppAccess has resolved res.locals.appModule).
// Workflow configuration of the application: administrators only, on every call. Rows are never removed:
// DELETE deactivates (PUT { isActive: true } re-activates). The database validates every value and
// answers CA400 / CA404 / CA409, which reach the client as 400 / 404 / 409 with the database's message.
const router = Router();
router.use(requireAdmin);

const moduleOf = (res: { locals: Record<string, unknown> }) => res.locals.appModule as AppModule;

/** GET /api/apps/:appId/workflow/settings - accessVersion changes whenever any configuration row changes (cache key) */
router.get('/settings', async (_req, res) => {
  res.json(await service.getWorkflowSettings(moduleOf(res)));
});

// ---- Teams of the application (global teams linked to it) ----

/** GET /teams?includeInactive= */
router.get('/teams', async (req, res) => {
  const { includeInactive } = parse(includeInactiveQuery, req.query);
  res.json({ data: await service.listTeams(moduleOf(res), includeInactive) });
});

/** POST /teams  { teamId, teamType, sortOrder?, isActive? } */
router.post('/teams', async (req, res) => {
  const body = parse(teamCreateBody, req.body);
  res.status(201).json({ message: 'Team added', data: await service.saveTeam(moduleOf(res), body, req.user!.id) });
});

/** PUT /teams/:id */
router.put('/teams/:id', async (req, res) => {
  const { id } = parse(idParam, req.params);
  const body = parse(teamUpdateBody, req.body);
  res.json({ message: 'Team saved', data: await service.saveTeam(moduleOf(res), { ...body, id }, req.user!.id) });
});

/** DELETE /teams/:id - deactivates the link */
router.delete('/teams/:id', async (req, res) => {
  const { id } = parse(idParam, req.params);
  await service.setConfigActive(moduleOf(res), 'team', id, false, req.user!.id);
  res.json({ message: 'Team deactivated' });
});

// ---- Processes / invoice types of the application (list, link, deactivate / re-activate) ----

/** GET /processes?includeInactive= */
router.get('/processes', async (req, res) => {
  const { includeInactive } = parse(includeInactiveQuery, req.query);
  res.json({ data: await service.listProcesses(moduleOf(res), includeInactive) });
});

/** POST /processes  { processId, sortOrder? } - links (or re-activates) a process */
router.post('/processes', async (req, res) => {
  const { processId, sortOrder } = parse(processLinkBody, req.body);
  res.status(201).json({ message: 'Process linked', data: await service.linkProcess(moduleOf(res), processId, sortOrder, req.user!.id) });
});

/** PUT /processes/:id  { isActive } - id as GET /processes returns it */
router.put('/processes/:id', async (req, res) => {
  const { id } = parse(idParam, req.params);
  const { isActive } = parse(processActiveBody, req.body);
  await service.setConfigActive(moduleOf(res), 'process', id, isActive, req.user!.id);
  res.json({ message: isActive ? 'Process activated' : 'Process deactivated' });
});

/** DELETE /processes/:id - deactivates the process for this application */
router.delete('/processes/:id', async (req, res) => {
  const { id } = parse(idParam, req.params);
  await service.setConfigActive(moduleOf(res), 'process', id, false, req.user!.id);
  res.json({ message: 'Process deactivated' });
});

// ---- Members (users with their team links and roles; roles come from teams) ----

/** GET /members?teamId=&roleCode=&search=&page=&limit=  (limit 1-100) - one row per team link */
router.get('/members', async (req, res) => {
  const { page, limit, ...filter } = parse(memberListQuery, req.query);
  res.json(toPagedDto(await service.listMembers(moduleOf(res), filter, page, limit), (m) => m));
});

/** POST /members  { name, email, alias?, team }  team = team NAME; adds one team link (CA409 only for the same team twice) */
router.post('/members', async (req, res) => {
  const body = parse(memberCreateBody, req.body);
  res.status(201).json({ message: 'Member added', data: await service.addMember(moduleOf(res), body) });
});

/** DELETE /members/:id - removes that team link (the user's other teams stay) */
router.delete('/members/:id', async (req, res) => {
  const { id } = parse(idParam, req.params);
  await service.removeMember(moduleOf(res), id);
  res.json({ message: 'Member removed' });
});

// ---- Roles ----

/** GET /roles?includeInactive= */
router.get('/roles', async (req, res) => {
  const { includeInactive } = parse(includeInactiveQuery, req.query);
  res.json({ data: await service.listRoles(moduleOf(res), includeInactive) });
});

router.post('/roles', async (req, res) => {
  const body = parse(roleCreateBody, req.body);
  res.status(201).json({ message: 'Role added', data: await service.saveRole(moduleOf(res), body, req.user!.id) });
});

router.put('/roles/:id', async (req, res) => {
  const { id } = parse(idParam, req.params);
  const body = parse(roleUpdateBody, req.body);
  res.json({ message: 'Role saved', data: await service.saveRole(moduleOf(res), { ...body, id }, req.user!.id) });
});

router.delete('/roles/:id', async (req, res) => {
  const { id } = parse(idParam, req.params);
  await service.setConfigActive(moduleOf(res), 'role', id, false, req.user!.id);
  res.json({ message: 'Role deactivated' });
});

// ---- Statuses and GP stages ----

/** GET /states?kind=STATUS|STAGE&includeInactive= */
router.get('/states', async (req, res) => {
  const { kind, includeInactive } = parse(stateListQuery, req.query);
  res.json({ data: await service.listStates(moduleOf(res), kind ?? null, includeInactive) });
});

router.post('/states', async (req, res) => {
  const body = parse(stateCreateBody, req.body);
  res.status(201).json({ message: 'Status added', data: await service.saveState(moduleOf(res), body, req.user!.id) });
});

router.put('/states/:id', async (req, res) => {
  const { id } = parse(idParam, req.params);
  const body = parse(stateUpdateBody, req.body);
  res.json({ message: 'Status saved', data: await service.saveState(moduleOf(res), { ...body, id }, req.user!.id) });
});

router.delete('/states/:id', async (req, res) => {
  const { id } = parse(idParam, req.params);
  await service.setConfigActive(moduleOf(res), 'state', id, false, req.user!.id);
  res.json({ message: 'Status deactivated' });
});

// ---- Transitions (who may move an invoice from which status to which) ----

/** GET /transitions?actorRoleId=&fromStateId=&toStateId=&processId=&search=&includeInactive=&page=&limit= */
router.get('/transitions', async (req, res) => {
  const { page, limit, ...filter } = parse(transitionListQuery, req.query);
  res.json(toPagedDto(await service.listTransitions(moduleOf(res), filter, page, limit), (t) => t));
});

router.post('/transitions', async (req, res) => {
  const body = parse(transitionCreateBody, req.body);
  res.status(201).json({ message: 'Transition added', data: await service.saveTransition(moduleOf(res), body, req.user!.id) });
});

router.put('/transitions/:id', async (req, res) => {
  const { id } = parse(idParam, req.params);
  const body = parse(transitionUpdateBody, req.body);
  res.json({ message: 'Transition saved', data: await service.saveTransition(moduleOf(res), { ...body, id }, req.user!.id) });
});

router.delete('/transitions/:id', async (req, res) => {
  const { id } = parse(idParam, req.params);
  await service.setConfigActive(moduleOf(res), 'transition', id, false, req.user!.id);
  res.json({ message: 'Transition deactivated' });
});

// ---- Field access (screen x field x role x status -> EDITABLE / READ_ONLY / HIDDEN) ----

/** GET /field-access?screen=&fieldKey=&roleId=&stateId=&includeInactive=&page=&limit= */
router.get('/field-access', async (req, res) => {
  const { page, limit, ...filter } = parse(fieldAccessListQuery, req.query);
  res.json(toPagedDto(await service.listFieldAccessRules(moduleOf(res), filter, page, limit), (r) => r));
});

router.post('/field-access', async (req, res) => {
  const body = parse(fieldAccessCreateBody, req.body);
  res.status(201).json({ message: 'Rule added', data: await service.saveFieldAccessRule(moduleOf(res), body, req.user!.id) });
});

router.put('/field-access/:id', async (req, res) => {
  const { id } = parse(idParam, req.params);
  const body = parse(fieldAccessUpdateBody, req.body);
  res.json({ message: 'Rule saved', data: await service.saveFieldAccessRule(moduleOf(res), { ...body, id }, req.user!.id) });
});

router.delete('/field-access/:id', async (req, res) => {
  const { id } = parse(idParam, req.params);
  await service.setConfigActive(moduleOf(res), 'field_access', id, false, req.user!.id);
  res.json({ message: 'Rule deactivated' });
});

// ---- Change log of the configuration ----

/** GET /audit?page=&limit= - newest first */
router.get('/audit', async (req, res) => {
  const { page, limit } = parse(auditQuery, req.query);
  res.json(toPagedDto(await service.listConfigAudit(moduleOf(res), page, limit), toAuditDto));
});

export default router;
