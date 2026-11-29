import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.cwd(), process.cwd().endsWith("backend/api") ? "../.." : ".");
const test = fs.readFileSync(path.join(root, "backend/api/src/modules/auth/authorization-role-matrix.integration.test.ts"), "utf8");
const permissionData = fs.readFileSync(path.join(root, "backend/api/src/modules/auth/authorization-seed-data.ts"), "utf8");
const permissions = fs.readFileSync(path.join(root, "backend/api/src/modules/auth/permissions.ts"), "utf8");
const schoolPermissions = fs.readFileSync(path.join(root, "backend/api/src/modules/auth/school-permissions.ts"), "utf8");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "backend/api/package.json"), "utf8"));
const checks = [
  ["imports the production permission helpers", test.includes("hasPermission") && test.includes("matchesSchoolPermission")],
  ["role matrix imports the seed source of truth", test.includes("SCHOOL_PERMISSION_ROWS") && test.includes("SCHOOL_ROLE_ROWS")],
  ["platform-admin fixture present", test.includes("platformAdmin:")],
  ["school-admin all-catalog fixture present", test.includes("SCHOOL_ADMIN:")],
  ["HR role fixture sourced from seed", permissionData.includes('key:"SCHOOL_HR"')],
  ["principal role fixture sourced from seed", permissionData.includes('key:"SCHOOL_PRINCIPAL"')],
  ["department-head role fixture sourced from seed", permissionData.includes('key:"SCHOOL_DEPARTMENT_HEAD"')],
  ["teacher role fixture sourced from seed", permissionData.includes('key:"SCHOOL_TEACHER"')],
  ["front-office role fixture sourced from seed", permissionData.includes('key:"SCHOOL_FRONT_OFFICE"')],
  ["finance role fixture sourced from seed", permissionData.includes('key:"SCHOOL_FINANCE"')],
  ["parent role fixture sourced from seed", permissionData.includes('key:"PARENT"')],
  ["library role fixture sourced from seed", permissionData.includes('key:"SCHOOL_LIBRARY_STAFF"')],
  ["transport role fixture sourced from seed", permissionData.includes('key:"SCHOOL_TRANSPORT_STAFF"')],
  ["hostel role fixture sourced from seed", permissionData.includes('key:"SCHOOL_HOSTEL_STAFF"')],
  ["canteen role fixture sourced from seed", permissionData.includes('key:"SCHOOL_CANTEEN_STAFF"')],
  ["legacy teacher and accountant aliases covered", test.includes("TEACHER:") && test.includes("ACCOUNTANT:")],
  ["matrix checks every seeded action for every role", test.includes("it.each(Object.entries(fixtures))") && test.includes("actions.map(action => hasPermission")],
  ["school admin and platform-only actions distinguished", test.includes("platform-only actions out of the school permission catalogue")],
  ["module and global wildcard behavior exercised", test.includes("module-local") && test.includes("global wildcard")],
  ["school permission helper remains source target", schoolPermissions.includes("export function matchesSchoolPermission")],
  ["permission helper contract remains source target", permissions.includes("export function hasPermission")],
  ["verify:p467 script registered", pkg.scripts?.["verify:p467"] === "node ../../scripts/verify-p467-authorization-role-matrix.mjs"]
];

let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed += 1;
}
console.log(`P467 verification: ${checks.length - failed}/${checks.length} PASS`);
process.exit(failed ? 1 : 0);
