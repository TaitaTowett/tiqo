import handler from "../netlify/functions/stk-push.mjs";

export async function POST(request) {
  return handler(request);
}
