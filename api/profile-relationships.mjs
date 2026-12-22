import handler from "../netlify/functions/profile-relationships.mjs";
import { corsPreflight } from "../netlify/lib/daraja.mjs";

export async function OPTIONS(request) { return corsPreflight(request); }
export async function GET(request) { return handler(request); }
export async function POST(request) { return handler(request); }
