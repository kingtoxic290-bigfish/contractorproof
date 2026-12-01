import { Request, Response } from "express";
import { financeService } from "../services/finance.service";
import { ApiError } from "../http/errors";

function actor(req: Request) { return (req as any).user; }

export async function listExpenses(req: Request, res: Response) {
  try {
    const rows = await financeService.listExpenses(actor(req), req.params.projectId, req.query);
    res.json({ expenses: rows });
  } catch (e: any) {
    if (e instanceof ApiError) return res.status(e.statusCode).json({ error: e.code, message: e.message });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function createExpense(req: Request, res: Response) {
  try {
    const row = await financeService.createExpense(actor(req), req.params.projectId, req.body || {});
    res.status(201).json({ expense: row });
  } catch (e: any) {
    if (e instanceof ApiError) return res.status(e.statusCode).json({ error: e.code, message: e.message });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function correctExpense(req: Request, res: Response) {
  try {
    const row = await financeService.correctExpense(actor(req), req.params.projectId, req.params.expenseId, req.body || {});
    res.status(201).json({ expense: row });
  } catch (e: any) {
    if (e instanceof ApiError) return res.status(e.statusCode).json({ error: e.code, message: e.message });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function getProjectFinanceOverview(req: Request, res: Response) {
  try {
    const overview = await financeService.getProjectFinanceOverview(actor(req), req.params.projectId);
    res.json({ finance: overview });
  } catch (e: any) {
    if (e instanceof ApiError) return res.status(e.statusCode).json({ error: e.code, message: e.message });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
