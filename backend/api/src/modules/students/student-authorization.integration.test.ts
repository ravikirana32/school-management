import { beforeEach, describe, expect, it, vi } from "vitest";
import express, { type NextFunction, type Request, type Response } from "express";
import request from "supertest";

const mocks = vi.hoisted(() => ({
  membership: vi.fn(), permission: vi.fn(), tenant: vi.fn(), findMany: vi.fn(), count: vi.fn()
}));

vi.mock("../../lib/prisma.js", () => ({ prisma: {} }));
vi.mock("../auth/auth.middleware.js", () => ({
  authenticate: (req: Request, _res: Response, next: NextFunction) => {
    Object.assign(req, { auth: { userId: "teacher-1" } });
    next();
  }
}));
vi.mock("../auth/tenant-context.js", () => ({ withTenantContext: mocks.tenant }));
vi.mock("../auth/school-permissions.js", () => ({ hasSchoolPermission: mocks.permission }));
vi.mock("../schools/school-config.authorization.js", () => ({ hasActiveSchoolMembership: mocks.membership }));
vi.mock("../documents/document-storage.js", () => ({ createInlinePreviewUrl: vi.fn() }));

import { studentRouter } from "./student.routes.js";

const app = express();
app.use(express.json());
app.use("/students", studentRouter);

describe("student list route authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.membership.mockResolvedValue(true);
    mocks.permission.mockResolvedValue(true);
    mocks.findMany.mockResolvedValue([{ id: "student-a" }]);
    mocks.count.mockResolvedValue(1);
    mocks.tenant.mockImplementation((_prisma: unknown, _scope: unknown, work: (tx: unknown) => unknown) => work({
      student: { findMany: mocks.findMany, count: mocks.count }
    }));
  });

  const url = "/students/org-a/school-a/students";

  it("denies an inactive school member before permission or data access", async () => {
    mocks.membership.mockResolvedValue(false);
    const response = await request(app).get(url);
    expect(response.status).toBe(403);
    expect(mocks.permission).not.toHaveBeenCalled();
    expect(mocks.tenant).not.toHaveBeenCalled();
  });

  it("denies a member without students.read before tenant data access", async () => {
    mocks.permission.mockResolvedValue(false);
    const response = await request(app).get(url);
    expect(response.status).toBe(403);
    expect(response.body.error).toContain("students.read");
    expect(mocks.tenant).not.toHaveBeenCalled();
  });

  it("scopes an authorized student list to the path organization and school", async () => {
    const response = await request(app).get(url);
    expect(response.status).toBe(200);
    expect(mocks.membership).toHaveBeenCalledWith("teacher-1", "org-a", "school-a");
    expect(mocks.permission).toHaveBeenCalledWith("teacher-1", "org-a", "school-a", "students.read");
    expect(mocks.tenant).toHaveBeenCalledWith(expect.anything(), { organizationId: "org-a", schoolId: "school-a", userId: "teacher-1" }, expect.any(Function));
    expect(mocks.findMany).toHaveBeenCalledTimes(1);
    expect(mocks.findMany.mock.calls[0]?.[0].where).toMatchObject({ organizationId: "org-a", schoolId: "school-a" });
  });
});
