import { existsSync } from 'node:fs';

const canonicalDocs = [
  'docs/MASTER-ACTIVE-GAPS-REGISTER.md',
  'docs/MASTER-OPEN-GAPS-REGISTER.md',
  'docs/FINAL-DETAILS-ALL-FEATURES.md',
];
let passed = 0;
for (const path of canonicalDocs) {
  if (existsSync(path)) {
    passed++;
    console.log(`PASS canonical documentation exists: ${path}`);
  } else {
    console.error(`FAIL canonical documentation missing: ${path}`);
  }
}
const duplicateRootDocs = [
  'MASTER-ACTIVE-GAPS-REGISTER.md',
  'MASTER-OPEN-GAPS-REGISTER.md',
  'FINAL-DETAILS-ALL-FEATURES.md',
];
for (const path of duplicateRootDocs) {
  if (!existsSync(path)) {
    passed++;
    console.log(`PASS duplicate root documentation absent: ${path}`);
  } else {
    console.error(`FAIL duplicate root documentation remains: ${path}`);
  }
}
console.log(`C2-01 canonical documentation gate: ${passed}/${canonicalDocs.length + duplicateRootDocs.length} PASS`);
if (passed !== canonicalDocs.length + duplicateRootDocs.length) process.exit(1);
