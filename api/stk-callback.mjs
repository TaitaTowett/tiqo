import handler from "../netlify/functions/stk-callback.mjs";

export async function POST(request) {
  return handler(request);
}
