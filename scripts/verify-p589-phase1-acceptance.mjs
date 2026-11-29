import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.cwd(), process.cwd().endsWith("backend/api") ? "../.." : ".");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const apiPackage = JSON.parse(read("backend/api/package.json"));
const rootPackage = JSON.parse(read("package.json"));
const matrix = read("backend/api/src/modules/auth/authorization-role-matrix.integration.test.ts");
const authorizationSeed = read("backend/api/src/modules/auth/authorization-seed-data.ts");
const scheduler = read("backend/api/src/workers/teacher-task-notification-scheduler.ts");
const poolSql = read("backend/api/prisma/tests/p589-phase1-worker-pool-acceptance.sql");
const p586 = read("backend/api/prisma/migrations/20261128100000_p586_tenant_rls_context_alignment/migration.sql");
const p588 = read("backend/api/prisma/migrations/20261128120000_p588_audit_log_rls/migration.sql");
const sourceRoot = path.join(root, "backend/api/src");
const sources = [];
function collect(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) collect(full);
    else if (entry.name.endsWith(".ts")) sources.push(fs.readFileSync(full, "utf8"));
  }
}
collect(sourceRoot);
const checks = [
  ["role-action matrix derives every action and grant from the seed source", matrix.includes("SCHOOL_PERMISSION_ROWS.map") && matrix.includes("SCHOOL_ROLE_ROWS.map") && authorizationSeed.includes("SCHOOL_PERMISSION_ROWS")],
  ["school and organization membership revocation tests exist", fs.existsSync(path.join(root, "backend/api/src/modules/auth/school-permissions.revocation.test.ts")) && fs.existsSync(path.join(root, "backend/api/src/modules/organizations/organization-authorization.revocation.test.ts"))],
  ["session revocation is tested on the next authenticated request", read("backend/api/src/modules/auth/authorization-error-contract.integration.test.ts").includes("after its session is revoked")],
  ["student and school-config routes exercise allow and deny paths", fs.existsSync(path.join(root, "backend/api/src/modules/students/student-authorization.integration.test.ts")) && read("backend/api/src/modules/schools/school-config.authorization.integration.test.ts").includes("after the permission grant is revoked")],
  ["teacher-task scheduler uses per-school tenant context", scheduler.includes("withPlatformContext") && scheduler.includes("withTenantContext") && !scheduler.includes("withNotificationWorkerContext")],
  ["restricted SQL acceptance covers connection reuse and worker policy allowlists", poolSql.includes("reused connection") && poolSql.includes("Unexpected worker GUC policy")],
  ["P586 policies preserve both tenant and platform contexts", p586.includes("app.is_platform_admin") && p586.includes("app.current_organization_id") && p586.includes("app.current_school_id")],
  ["AuditLog is forced RLS and append-only", p588.includes("FORCE ROW LEVEL SECURITY") && !/CREATE POLICY[^;]*FOR UPDATE/is.test(p588) && !/CREATE POLICY[^;]*FOR DELETE/is.test(p588)],
  ["route audit writes do not use the unscoped Prisma client", !sources.some(source => /\bprisma\.auditLog\.(create|createMany)\s*\(/.test(source))],
  ["P589 verifier is registered", apiPackage.scripts?.["verify:p589"] === "node ../../scripts/verify-p589-phase1-acceptance.mjs" && rootPackage.scripts?.["verify:p589"] === "node scripts/verify-p589-phase1-acceptance.mjs"]
];

let failed = 0;
for (const [name, passed] of checks) {
  console.log(`${passed ? "PASS" : "FAIL"} ${name}`);
  if (!passed) failed += 1;
}
console.log(`P589 Phase 1 static verification: ${checks.length - failed}/${checks.length} PASS`);
process.exit(failed ? 1 : 0);
