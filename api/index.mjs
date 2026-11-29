// Vercel serverless function entry point. `npm run build:api` (part of the
// buildCommand in vercel.json) bundles server/app.ts into server-dist/app.mjs
// before functions are packaged. vercel.json rewrites all /api/* traffic here,
// and the Express app inside handles its own routing.
import app from '../server-dist/app.mjs';

export default app;
