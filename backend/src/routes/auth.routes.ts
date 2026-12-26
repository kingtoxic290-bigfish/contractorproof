import { Router } from "express";
import { login, me, register, refresh, logout, forgotPassword, resetPassword, changePassword } from "../controllers/auth.controller";
import { authenticate } from "../middleware/authenticate";
import { loginRateLimit } from "../middleware/rateLimit";

export const authRouter = Router();

authRouter.post("/register", register);
authRouter.post("/login", loginRateLimit, login);
authRouter.post("/refresh", refresh);
authRouter.post("/logout", authenticate, logout);
authRouter.get("/me", authenticate, me);
authRouter.post("/forgot-password", forgotPassword);
authRouter.post("/reset-password", resetPassword);
authRouter.post("/change-password", authenticate, changePassword);
