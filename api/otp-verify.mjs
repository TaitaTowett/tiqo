import handler from "../netlify/functions/otp-verify.mjs";

export async function POST(request) {
  return handler(request);
}
