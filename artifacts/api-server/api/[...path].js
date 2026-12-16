import app from "../dist/index.mjs";

// Vercel routes every /api/* request through this catch-all function.
// The Express app keeps its existing /api route prefix and all middleware.
export default app;
