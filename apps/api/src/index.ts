// Vercel entry. `pnpm bundle` (the build command) inlines the workspace packages into dist/routes.js first.
import { Hono } from "hono";
// @ts-ignore: built file, no type declarations
import routes from "../dist/routes.js";

const app = new Hono();
app.route("/", routes);

export default app;
