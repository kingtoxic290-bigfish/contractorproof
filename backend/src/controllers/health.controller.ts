import type { Request, Response } from "express";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export function getHealth(_req: Request, res: Response): void {
  res.json({
    status: "ok",
    service: "contractorproof-api",
  });
}

export async function getReadiness(_req: Request, res: Response): Promise<void> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: "ready",
      service: "contractorproof-api",
      database: "connected",
    });
  } catch (error) {
    res.status(503).json({
      status: "not ready",
      service: "contractorproof-api",
      database: "disconnected",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
}
