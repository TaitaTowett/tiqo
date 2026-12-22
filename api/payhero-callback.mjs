import handler from "../netlify/functions/payhero-callback.mjs";
import { corsPreflight } from "../netlify/lib/payhero.mjs";

export async function OPTIONS(request) { return corsPreflight(request); }
export async function POST(request) { return handler(request); }
