# P594 — Phase 5 academic delivery acceptance

**Status:** Phase 5 complete; restricted-role live acceptance passed on 2026-12-02.

## Acceptance environment

The acceptance used a disposable Docker PostgreSQL database and Redis instance. Production API route handlers ran under a restricted, non-owner `NOBYPASSRLS` database role. No production database was used. The run is reproducible with `corepack pnpm --dir backend/api accept:p594:live` and the disposable database/Redis connection variables documented in the development session.

## Journey covered

The P594 harness runs the P592 admission prerequisite and carries the same school, student, grade, section and academic-year context through the academic workflow:

1. Student timetable reads a timetable linked to the curriculum subject.
2. Teacher records attendance; replaying the same request is idempotent and changing the payload for the same idempotency key returns a conflict. Student attendance view reflects the saved record.
3. Teacher creates a subject-linked lesson plan and homework. Approval is required; self-approval is denied. After approval and publication, the student submits homework and the teacher grades it.
4. A subject-assigned teacher sees the eligible exam roster, records marks, and publishes results. Exam roster/mark operations enforce active enrollment and teacher assignment scope. Student results expose absence/exemption and assessment components.
5. Report-card aggregation applies configured components, maximum marks, pass threshold, grade bands and rank policy. A separate approver approves the report card; the generated PDF is privately stored and visible to the permitted Parent and Student. Notification and audit records are verified.
6. The eligible-exams route, schema activation, and curriculum subject links for homework and exams are covered in the acceptance.

## Verification recorded

- P594 restricted-role PostgreSQL acceptance: PASS (including P592 prerequisite).
- API tests: 394 tests across 79 files passed.
- API build and API, School Admin, Teacher Mobile, Student Mobile and Parent Mobile typechecks passed.
- Static verifiers P411–P412, P416, P418–P424, P484–P486 and P103 passed.
- School Admin production build passed. Teacher, Student and Parent Expo exports passed for web, iOS and Android bundles. Prisma Client generation and Prisma schema validation passed.
- `git diff --check` passed in the final workspace check.

Expo export is a bundle build and does not constitute iOS/Android device acceptance. The School Admin build emitted a non-blocking warning that its main JavaScript chunk exceeds 500 kB.

## Limits and remaining follow-up

This phase closure is for the implemented API/database/web/mobile workflow and restricted-role live journey. No physical iOS or Android device was exercised. P103 still tracks device persistence/restart/account-switch checks and broader offline synchronization/retry recovery. Those are cross-cutting mobile resilience follow-ups and remain open in the cumulative gap register; P594 only verifies the attendance idempotency/conflict behavior through the API acceptance.

Phase 6 is fees, payments and accounting; see the master roadmap for its scope and exit criteria.
