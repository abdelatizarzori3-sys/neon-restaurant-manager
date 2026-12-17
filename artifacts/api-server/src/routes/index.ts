import { Router, type IRouter } from "express";
import authRouter from "./auth";
import healthRouter from "./health";
import menuRouter from "./menu";
import workspaceRouter from "./workspace";
import storefrontRouter from "./storefront";
import paymentsRouter from "./payments";
import platformRouter from "./platform";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(workspaceRouter);
router.use(storefrontRouter);
router.use(paymentsRouter);
router.use(platformRouter);
router.use(menuRouter);

export default router;
