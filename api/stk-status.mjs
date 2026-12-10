import handler from "../netlify/functions/stk-status.mjs";

export async function GET(request) {
  return handler(request);
}
