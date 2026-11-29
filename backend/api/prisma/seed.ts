import { PrismaClient } from '@prisma/client';
import { SCHOOL_PERMISSION_ROWS, SCHOOL_ROLE_ROWS } from '../src/modules/auth/authorization-seed-data.js';

const prisma = new PrismaClient();

async function main() {
  await prisma.platformSetting.upsert({
    where: { key: 'platform.name' },
    update: {},
    create: { key: 'platform.name', value: 'School Management SaaS' },
  });


  const permissionRows = SCHOOL_PERMISSION_ROWS;
  for (const [key,module,action] of permissionRows) {
    await prisma.permission.upsert({where:{key},update:{module,action},create:{key,module,action,description:`${action} permission for ${module}`}});
  }
  const roleRows = SCHOOL_ROLE_ROWS;
  for (const roleDef of roleRows) {
    const role = await prisma.role.upsert({where:{key:roleDef.key},update:{name:roleDef.name,scopeType:"SCHOOL",isSystem:true},create:{key:roleDef.key,name:roleDef.name,scopeType:"SCHOOL",isSystem:true}});
    const permissions = await prisma.permission.findMany({where:{key:{in:[...roleDef.permissions]}}});
    for (const permission of permissions) {
      await prisma.rolePermission.upsert({where:{roleId_permissionId:{roleId:role.id,permissionId:permission.id}},update:{},create:{roleId:role.id,permissionId:permission.id}});
    }
  }
  const organizationRoles = [
    { key: "ORG_OWNER", name: "Organization Owner" },
    { key: "ORG_ADMIN", name: "Organization Administrator" },
  ];
  for (const roleDef of organizationRoles) {
    await prisma.role.upsert({
      where: { key: roleDef.key },
      update: { name: roleDef.name, scopeType: "ORGANIZATION", isSystem: true },
      create: { key: roleDef.key, name: roleDef.name, scopeType: "ORGANIZATION", isSystem: true },
    });
  }
  for (const alias of [
    { key: "TEACHER", name: "Teacher", sourceKey: "SCHOOL_TEACHER" },
    { key: "ACCOUNTANT", name: "Accountant", sourceKey: "SCHOOL_FINANCE" },
  ]) {
    const role = await prisma.role.upsert({
      where: { key: alias.key },
      update: { name: alias.name, scopeType: "SCHOOL", isSystem: true },
      create: { key: alias.key, name: alias.name, scopeType: "SCHOOL", isSystem: true },
    });
    const source = await prisma.role.findUniqueOrThrow({ where: { key: alias.sourceKey } });
    for (const link of await prisma.rolePermission.findMany({ where: { roleId: source.id } })) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: link.permissionId } },
        update: {},
        create: { roleId: role.id, permissionId: link.permissionId },
      });
    }
  }
  // School administrators receive the complete permission catalogue. This also
  // repairs existing SCHOOL_ADMIN role links on every idempotent seed run.
  const schoolAdminRole = await prisma.role.upsert({
    where: { key: "SCHOOL_ADMIN" },
    update: { name: "School Administrator", scopeType: "SCHOOL", isSystem: true },
    create: { key: "SCHOOL_ADMIN", name: "School Administrator", scopeType: "SCHOOL", isSystem: true },
  });
  const allSchoolPermissions = await prisma.permission.findMany();
  for (const permission of allSchoolPermissions) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: schoolAdminRole.id, permissionId: permission.id } },
      update: {},
      create: { roleId: schoolAdminRole.id, permissionId: permission.id },
    });
  }

  const plans = [
    {
      key: "STARTER", name: "Starter", description: "For small schools getting started",
      monthlyPrice: "1999.00", quarterlyPrice: "5697.00", yearlyPrice: "21588.00",
      trialDays: 14, sortOrder: 1,
      entitlements: { staff: true, admissions: true, students: true, attendance: true, fees: true, exams: true, parentPortal: true, teacherApp: true, academicConfiguration: true, curriculumConfiguration: true, advancedReports: false, transport: false, apiAccess: false },
      limits: { students: 500, schools: 1, staff: 50, storageGb: 10 }
    },
    {
      key: "PROFESSIONAL", name: "Professional", description: "For growing schools",
      monthlyPrice: "3999.00", quarterlyPrice: "11397.00", yearlyPrice: "43188.00",
      trialDays: 14, sortOrder: 2,
      entitlements: { staff: true, admissions: true, students: true, attendance: true, fees: true, exams: true, parentPortal: true, teacherApp: true, academicConfiguration: true, curriculumConfiguration: true, advancedReports: true, transport: true, apiAccess: false },
      limits: { students: 2000, schools: 3, staff: 200, storageGb: 50 }
    },
    {
      key: "ENTERPRISE", name: "Enterprise", description: "For large and multi-campus institutions",
      monthlyPrice: "7999.00", quarterlyPrice: "22797.00", yearlyPrice: "86388.00",
      trialDays: 30, sortOrder: 3,
      entitlements: { staff: true, admissions: true, students: true, attendance: true, fees: true, exams: true, parentPortal: true, teacherApp: true, academicConfiguration: true, curriculumConfiguration: true, advancedReports: true, transport: true, apiAccess: true, customBranding: true },
      limits: { students: 10000, schools: 20, staff: 1000, storageGb: 250 }
    }
  ];
  for (const plan of plans) {
    await prisma.subscriptionPlan.upsert({
      where: { key: plan.key },
      update: { name: plan.name, description: plan.description, monthlyPrice: plan.monthlyPrice,
        quarterlyPrice: plan.quarterlyPrice, yearlyPrice: plan.yearlyPrice, trialDays: plan.trialDays,
        sortOrder: plan.sortOrder, entitlements: plan.entitlements, limits: plan.limits, isActive: true, isPublic: true },
      create: { ...plan, currency: "INR", isActive: true, isPublic: true }
    });
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
