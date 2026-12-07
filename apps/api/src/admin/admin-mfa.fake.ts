import { Prisma } from "../../generated/prisma/index.js";
import type { PrismaService } from "../prisma/prisma.service.js";

// Test-only: an in-memory admin_mfa table with the few calls AdminMfaService
// makes, conditional updates included — so its specs need no database.

interface Row {
  emailHash: string;
  secretEncrypted: string;
  recoveryCodeHashes: string[];
  lastUsedStep: bigint;
  enrolledAt: Date;
  updatedAt: Date;
}

interface Where {
  emailHash: string;
  lastUsedStep?: { lt: bigint };
  recoveryCodeHashes?: { has: string };
}

export function fakeAdminMfaPrisma() {
  const rows = new Map<string, Row>();
  const matches = (row: Row, where: Where) =>
    row.emailHash === where.emailHash &&
    (where.lastUsedStep === undefined || row.lastUsedStep < where.lastUsedStep.lt) &&
    (where.recoveryCodeHashes === undefined || row.recoveryCodeHashes.includes(where.recoveryCodeHashes.has));

  const adminMfa = {
    findUnique: async ({ where }: { where: { emailHash: string } }) => {
      const row = rows.get(where.emailHash);
      return row ? { ...row, recoveryCodeHashes: [...row.recoveryCodeHashes] } : null;
    },
    create: async ({ data }: { data: Omit<Row, "enrolledAt" | "updatedAt"> }) => {
      if (rows.has(data.emailHash)) {
        throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" });
      }
      const row = { ...data, enrolledAt: new Date(), updatedAt: new Date() };
      rows.set(data.emailHash, row);
      return row;
    },
    updateMany: async ({ where, data }: { where: Where; data: Partial<Row> }) => {
      const row = rows.get(where.emailHash);
      if (!row || !matches(row, where)) return { count: 0 };
      Object.assign(row, data, { updatedAt: new Date() });
      return { count: 1 };
    },
    update: async ({ where, data }: { where: { emailHash: string }; data: Partial<Row> }) => {
      const row = rows.get(where.emailHash);
      if (!row) throw new Error("No such row");
      Object.assign(row, data, { updatedAt: new Date() });
      return row;
    },
  };

  return { rows, prisma: { client: { adminMfa } } as unknown as PrismaService };
}
