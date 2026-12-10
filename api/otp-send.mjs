import handler from "../netlify/functions/otp-send.mjs";

export async function POST(request) {
  return handler(request);
}
