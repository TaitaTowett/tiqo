import handler from "../netlify/functions/payhero-stk-status.mjs";
import { corsPreflight } from "../netlify/lib/payhero.mjs";

export async function OPTIONS(request) { return corsPreflight(request); }
export async function GET(request) { return handler(request); }
