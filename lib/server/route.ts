import "server-only";
import { NotFound } from "./jobOps";

/**
 * Whether the board itself sent the request. Any page open in the browser can post to 127.0.0.1, so what costs the user
 * something asks for JSON (which another site cannot send without permission), the same origin and a local address.
 */
export function fromBoard(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  const host = (req.headers.get("host") ?? "").replace(/:\d+$/, "");
  return (!site || site === "same-origin") && ["127.0.0.1", "localhost", "[::1]"].includes(host) && !!req.headers.get("content-type")?.startsWith("application/json");
}

/** Runs a route handler body and turns errors into JSON responses the board can show. */
export async function handle(fn: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json(await fn());
  } catch (e) {
    const status = e instanceof NotFound ? 404 : e instanceof SyntaxError ? 400 : 500;
    return Response.json({ error: (e as Error).message }, { status });
  }
}
