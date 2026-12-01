import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import * as c from "../controllers/finance.controller";

export const financeRouter = Router();
financeRouter.use(authenticate);
financeRouter.get("/projects/:projectId/finance/overview", c.getProjectFinanceOverview);
financeRouter.get("/projects/:projectId/finance/expenses", c.listExpenses);
financeRouter.post("/projects/:projectId/finance/expenses", c.createExpense);
financeRouter.post("/projects/:projectId/finance/expenses/:expenseId/correct", c.correctExpense);
