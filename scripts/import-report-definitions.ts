// Usage: npm run reports:import -- [--dry-run] [--dir <folder>] [--app GP] [--folder "GP Reports"] [--folder-map "<sourceFolder>=<Folder name>;..."] [--owner admin] [--skip-existing] [--private]
//
// Creates / updates the saved reports described by shared/project-details/report-defs-gp/*.json THROUGH the reports service (the same
// validation, rights and database functions as the UI; no direct SQL), owned by the owner user (an Admin), in the report folder.
// Re-runnable: a report is found by name; it is updated only when its definition differs from the file (--skip-existing leaves
// existing reports' DEFINITIONS alone; their visibility / folder are still brought in line). Reports are PUBLIC (visible to every user of the module,
// like the Salesforce folders shared View with everyone) unless --private. Reports belong to one app MODULE (slug): use the slug the UI uses (GP = "General Payments"; gp-tool, gpp are other
// modules of the same application, each with its own reports). --dry-run validates every file (schema + a 1-row run in the database) and writes nothing.
// Needs the DB_* variables (LOCAL database) like the API. Never run it against a shared database without asking.
import fs from 'node:fs';
import path from 'node:path';
import { findUserForLogin } from '../src/modules/auth/users/users.dal.js';
import { findAppModule } from '../src/modules/common/apps/apps.service.js';
import { closePool } from '../src/core/db/pool.js';
import { parseReportFile, sameDefinition, uniqueReportNames, type ReportDefinitionFile } from '../src/modules/common/reports/reports.import.js';
import {
  createAppReport, listAppReportFolders, listAppReports, openAppReport, previewAppReport, updateAppReport,
} from '../src/modules/common/reports/reports.service.js';
import type { ReportDefinition } from '../src/modules/common/reports/reports.models.js';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string, fallback: string) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const dryRun = flag('--dry-run');
const skipExisting = flag('--skip-existing');
const isPublic = !flag('--private');
const dir = path.resolve(option('--dir', '../shared/project-details/report-defs-gp'));
const appSlug = option('--app', 'GP');
const folderName = option('--folder', 'GP Reports');
const ownerLogin = option('--owner', 'admin');
// files whose `sourceFolder` (Salesforce folder) is listed go to that folder, all others to --folder
const folderMap = new Map<string, string>();
for (const pair of option('--folder-map', '').split(';')) {
  const [source, target] = pair.split('=').map((x) => x.trim());
  if (source && target) folderMap.set(source, target);
}

const message = (err: unknown) => {
  const e = err as { message?: string; details?: unknown };
  return e?.message ?? String(err);
};

const main = async () => {
  const owner = await findUserForLogin(ownerLogin);
  if (!owner || owner.role !== 'Admin') throw new Error(`Owner '${ownerLogin}' must be an existing Admin user`);
  const appModule = await findAppModule(appSlug);
  if (!appModule) throw new Error(`Application '${appSlug}' not found`);
  const folders = await listAppReportFolders(appModule, owner.id);
  const folderNamed = (name: string) => {
    const f = folders.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!f) throw new Error(`Report folder '${name}' not found in ${appSlug}`);
    return f;
  };
  folderNamed(folderName);
  for (const name of folderMap.values()) folderNamed(name);

  // every report the owner can see, by lower-case name
  const existing = new Map<string, { id: string }>();
  for (let page = 1; ; page += 1) {
    const { rows, totalPages } = await listAppReports(appModule, owner.id, { search: '', ownership: 'all', type: 'all', page, limit: 100 });
    for (const r of rows) existing.set(r.name.toLowerCase(), { id: r.id });
    if (page >= totalPages) break;
  }

  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_')).sort();
  const counts = { created: 0, updated: 0, unchanged: 0, skipped: 0, failed: 0 };
  console.log(`${dryRun ? 'DRY RUN: ' : ''}${files.length} definition files from ${dir} -> ${appSlug} / folder '${folderName}'${folderMap.size ? ` (+ map ${[...folderMap].map(([k, v]) => `${k}=${v}`).join('; ')})` : ''}, owner ${ownerLogin}`);

  const raws = files.map((file) => {
    try { return JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as ReportDefinitionFile; } catch { return {} as ReportDefinitionFile; }
  });
  // the same title twice (different Salesforce reports): the later file becomes "<name> (2)"
  const names = uniqueReportNames(raws.map((r) => (typeof r.name === 'string' ? r.name : '')));

  for (const [i, file] of files.entries()) {
    const label = file.replace(/\.json$/, '');
    try {
      const raw = { ...raws[i], name: names[i] || raws[i].name };
      if (names[i] !== raws[i].name) console.log(`  note    ${label}: name used by an earlier file, imported as '${names[i]}'`);
      const folder = folderNamed(folderMap.get(String((raws[i] as { sourceFolder?: unknown }).sourceFolder ?? '')) ?? folderName);
      // a report with no column left (all its Salesforce fields are missing here) cannot run: listed as skipped, not as a failure
      const cols = (raw.definition as { columns?: unknown } | undefined)?.columns;
      if (Array.isArray(cols) && cols.length === 0) {
        counts.skipped += 1;
        console.log(`  skipped ${label}: no column left (its fields are missing in this app); not created / not changed`);
        continue;
      }
      const parsed = parseReportFile(raw, folder.id, isPublic);
      if (!parsed.ok) throw new Error(`invalid definition - ${parsed.reason}`);
      const { report } = parsed;
      const found = existing.get(report.name.toLowerCase());

      if (dryRun) {
        // the database checks field keys, operators, values and the PO kinds (CA400): a 1-row run, nothing is written
        await previewAppReport(appModule, owner.id, report.reportType, report.definition as ReportDefinition, 1, 1);
        const stored = found ? await openAppReport(appModule, found.id, owner.id) : null;
        const same = stored && stored.isPublic === isPublic && stored.folderId === folder.id && (skipExisting || sameDefinition(stored.definition, report.definition));
        const action = !stored ? 'would create' : same ? 'unchanged' : 'would update';
        console.log(`  ok      ${report.name}  [${report.reportType}] ${action}`);
        counts[!stored ? 'created' : same ? 'unchanged' : 'updated'] += 1;
        continue;
      }

      if (!found) {
        await createAppReport(appModule, owner.id, report);
        counts.created += 1;
        console.log(`  created ${report.name}  [${report.reportType}]`);
      } else {
        const stored = await openAppReport(appModule, found.id, owner.id);
        const sameVisibility = stored.isPublic === isPublic && stored.folderId === folder.id;
        const sameDef = sameDefinition(stored.definition, report.definition);
        if (sameVisibility && (sameDef || skipExisting)) {
          counts[skipExisting && !sameDef ? 'skipped' : 'unchanged'] += 1;
          console.log(`  ${skipExisting && !sameDef ? 'skipped' : 'same   '} ${report.name}`);
        } else {
          await updateAppReport(appModule, found.id, owner.id, {
            name: stored.name, description: stored.description ?? undefined, isPublic, folderId: folder.id,
            definition: (skipExisting ? stored.definition : report.definition) as ReportDefinition,
          });
          counts.updated += 1;
          console.log(`  updated ${report.name}${skipExisting && !sameDef ? '  (visibility / folder only, definition kept)' : ''}`);
        }
      }
    } catch (err) {
      counts.failed += 1;
      console.log(`  FAILED  ${label}: ${message(err)}`);
    }
  }
  console.log(`\n${dryRun ? 'Dry run' : 'Import'} done: ${JSON.stringify(counts)}`);
  if (dryRun) console.log('(dry run: created / updated / unchanged = what the real run would do; nothing was written)');
  process.exitCode = counts.failed ? 1 : 0;
};

main().catch((err) => {
  console.error(message(err));
  process.exitCode = 1;
}).finally(() => closePool());
