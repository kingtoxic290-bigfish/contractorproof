import { Prisma } from "@prisma/client";
export function asVisibility(v: any, fallback: "INTERNAL"|"SHARED_WITH_CLIENT" = "INTERNAL") {
  return v === "SHARED_WITH_CLIENT" ? "SHARED_WITH_CLIENT" : fallback;
}
export type Json = Prisma.InputJsonValue;
