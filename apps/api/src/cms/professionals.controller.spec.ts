import { BadRequestException, NotFoundException } from "@nestjs/common";
import { ProfessionalsController } from "./professionals.controller.js";
import type { PrismaService } from "../prisma/prisma.service.js";
import type { TenantContextService } from "../tenant/tenant-context.service.js";

const TENANT = "11111111-1111-4111-8111-111111111111";
const PRO = "22222222-2222-4222-8222-222222222222";

function setup(login: { id: string; isActive: boolean } | null = { id: "u1", isActive: true }) {
  const state = { login: login ? { ...login, sessionVersion: 3 } : null };
  const tx = {
    tenantUser: {
      findFirst: jest.fn(async () => state.login),
      update: jest.fn(async ({ data }: { data: { isActive: boolean; sessionVersion?: { increment: number } } }) => {
        if (!state.login) throw new Error("no login");
        state.login.isActive = data.isActive;
        if (data.sessionVersion) state.login.sessionVersion += data.sessionVersion.increment;
      }),
    },
    pushSubscription: { deleteMany: jest.fn(async () => ({ count: 1 })) },
    professional: {
      findUniqueOrThrow: jest.fn(async () => ({
        id: PRO,
        tenantId: TENANT,
        name: "Mariam",
        nameI18n: null,
        locationId: null,
        isActive: true,
        createdAt: new Date(),
        serviceProfessionals: [],
        tenantUser: state.login ? { ...state.login, inviteTokenHash: null } : null,
        _count: { appointments: 0 },
      })),
    },
  };
  const prisma = { forTenant: (fn: (client: typeof tx) => unknown) => fn(tx) } as unknown as PrismaService;
  const context = { current: { tenantId: TENANT } } as unknown as TenantContextService;
  return { controller: new ProfessionalsController(prisma, context), tx, state };
}

// R320: the owner turns a professional's login off and on
describe("ProfessionalsController.setLogin", () => {
  it("turning a login off ends every session of it and stops its alerts", async () => {
    const { controller, tx, state } = setup();

    const summary = await controller.setLogin(PRO, { active: false });

    expect(state.login).toMatchObject({ isActive: false, sessionVersion: 4 });
    expect(tx.pushSubscription.deleteMany).toHaveBeenCalledWith({ where: { tenantId: TENANT, tenantUserId: "u1" } });
    expect(summary.cmsLoginActive).toBe(false);
  });

  it("turning it back on lets it sign in again, without touching sessions", async () => {
    const { controller, state } = setup({ id: "u1", isActive: false });

    const summary = await controller.setLogin(PRO, { active: true });

    expect(state.login).toMatchObject({ isActive: true, sessionVersion: 3 });
    expect(summary.cmsLoginActive).toBe(true);
  });

  it("changes nothing when asked for the state it's already in", async () => {
    const { controller, tx } = setup();

    await controller.setLogin(PRO, { active: true });

    expect(tx.tenantUser.update).not.toHaveBeenCalled();
  });

  it("refuses a professional without a login, and anything but true or false", async () => {
    await expect(setup(null).controller.setLogin(PRO, { active: false })).rejects.toThrow(NotFoundException);
    await expect(setup().controller.setLogin(PRO, { active: "no" } as unknown as { active: boolean })).rejects.toThrow(BadRequestException);
  });
});

// R710: signing in looks emails up in lowercase, so that's how an invite stores them
describe("ProfessionalsController.invite", () => {
  const inviting = () => {
    const create = jest.fn(async ({ data }: { data: { email: string } }) => ({ id: "u2", ...data }));
    const tx = {
      professional: { findUniqueOrThrow: jest.fn(async () => ({ id: PRO })) },
      tenantUser: { findUnique: jest.fn(async () => null), create },
    };
    const prisma = { forTenant: (fn: (client: typeof tx) => unknown) => fn(tx) } as unknown as PrismaService;
    const context = { current: { tenantId: TENANT } } as unknown as TenantContextService;
    return { controller: new ProfessionalsController(prisma, context), create };
  };

  it("stores the email trimmed and in lowercase", async () => {
    const { controller, create } = inviting();

    await expect(controller.invite(PRO, { email: " Nino@Example.ge " })).resolves.toMatchObject({ email: "nino@example.ge" });
    expect(create.mock.calls[0]?.[0].data.email).toBe("nino@example.ge");
  });

  it("refuses an empty email", async () => {
    await expect(inviting().controller.invite(PRO, { email: "  " })).rejects.toThrow(BadRequestException);
  });
});
