import { checkRateLimit } from "../lib/rate-limit.mjs";
import { getRedis } from "../lib/storage.mjs";
import { firebaseConfig, firestoreDatabaseId } from "../../firebase-config.js";
import { corsPreflight, jsonResponse, withCors } from "../lib/daraja.mjs";

const PROFILE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const FOLLOW_SCRIPT = `
local add = ARGV[1] == '1'
if add then
  redis.call('SADD', KEYS[1], ARGV[2])
  redis.call('SADD', KEYS[2], ARGV[3])
  if ARGV[4] == 'subscribe' then
    redis.call('HSET', KEYS[3], ARGV[2], ARGV[5])
  end
else
  redis.call('SREM', KEYS[1], ARGV[2])
  redis.call('SREM', KEYS[2], ARGV[3])
  if ARGV[4] == 'subscribe' then redis.call('HDEL', KEYS[3], ARGV[2]) end
end
return redis.call('SCARD', KEYS[1])
`;

function keys(profileId, uid, kind) {
  const profileSet = `xperienze:profile:${profileId}:${kind}`;
  const userSet = `xperienze:user:${uid}:${kind}`;
  return [profileSet, userSet, `xperienze:profile:${profileId}:subscriber-email`];
}

async function verifyToken(request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (!token || token.length > 5000) return null;
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: token }), signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) return null;
  const user = (await response.json()).users?.[0];
  return user?.localId ? { uid: user.localId, email: String(user.email || "").slice(0, 254) } : null;
}

async function profileExists(profileId) {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/organizers/${encodeURIComponent(profileId)}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
  const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
  return response.ok;
}

async function counts(redis, profileId) {
  const [followers, subscribers] = await Promise.all([
    redis.scard(`xperienze:profile:${profileId}:follow`),
    redis.scard(`xperienze:profile:${profileId}:subscribe`)
  ]);
  return { followerCount: Number(followers) || 0, subscriberCount: Number(subscribers) || 0 };
}

async function handle(request) {
  if (!["GET", "POST"].includes(request.method)) return jsonResponse({ error: "Use GET or POST for profile relationships." }, 405);
  try {
    const limit = await checkRateLimit(request, { name: "profile-relationships", limit: 90, windowSeconds: 3600 });
    if (!limit.allowed) return jsonResponse({ error: "Too many profile requests. Try again later." }, 429);
  } catch { return jsonResponse({ error: "Profile service is temporarily unavailable." }, 503); }

  let input = {};
  if (request.method === "POST") {
    try { input = await request.json(); } catch { return jsonResponse({ error: "Request body must be valid JSON." }, 400); }
  }
  const url = new URL(request.url);
  const profileId = String(input.profileId || url.searchParams.get("profileId") || "");
  const action = String(input.action || "");
  if (profileId && !PROFILE_ID.test(profileId)) return jsonResponse({ error: "Invalid profile." }, 400);
  const redis = getRedis();

  if (request.method === "POST" && action === "event-created") {
    const user = await verifyToken(request);
    const eventId = String(input.eventId || "");
    if (!user) return jsonResponse({ error: "Sign in as the event organizer to send subscriber updates." }, 401);
    if (!PROFILE_ID.test(eventId)) return jsonResponse({ error: "Invalid event." }, 400);
    const documentUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/events/${encodeURIComponent(eventId)}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const eventResponse = await fetch(documentUrl, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    if (!eventResponse.ok) return jsonResponse({ error: "Event could not be verified." }, 404);
    const fields = (await eventResponse.json()).fields || {};
    if (fields.organizerId?.stringValue !== user.uid) return jsonResponse({ error: "Only the event organizer can notify subscribers." }, 403);
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!apiKey || !from) return jsonResponse({ notified: 0, configured: false, message: "Email notifications are not configured yet." }, 503);
    const notificationLock = await redis.set(`xperienze:profile:event-notified:${eventId}`, "1", { nx: true, ex: 365 * 24 * 60 * 60 });
    if (notificationLock !== "OK") return jsonResponse({ notified: 0, configured: true, alreadySent: true });
    const subscriberIds = await redis.smembers(`xperienze:profile:${user.uid}:subscribe`);
    const organizerUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/organizers/${encodeURIComponent(user.uid)}?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const organizerResponse = await fetch(organizerUrl, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    const organizerName = organizerResponse.ok ? ((await organizerResponse.json()).fields?.name?.stringValue || "an organiser you subscribed to") : "an organiser you subscribed to";
    const name = fields.name?.stringValue || "A new event";
    const siteUrl = String(process.env.SITE_URL || "https://xperienze.co.ke").replace(/\/+$/, "");
    let notified = 0;
    let failed = 0;
    const notificationTargets = [];
    for (const subscriberId of subscriberIds) {
      let details;
      try { details = JSON.parse(await redis.hget(`xperienze:profile:${user.uid}:subscriber-email`, subscriberId) || "null"); } catch { details = null; }
      if (details?.email && details.notifications !== false) notificationTargets.push(details.email);
    }
    for (let index = 0; index < notificationTargets.length; index += 5) {
      const results = await Promise.all(notificationTargets.slice(index, index + 5).map(async (email) => {
        try {
          const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              from,
              to: [email],
              subject: `New event from ${organizerName}: ${name}`,
              text: `${name}\n${fields.venue?.stringValue || "Venue to be announced"}\n${fields.date?.stringValue || "Date to be announced"} · ${fields.time?.stringValue || ""}\n\nView and book: ${siteUrl}/?event=${encodeURIComponent(name)}\n\nYou received this because you subscribed to ${organizerName} on XPERIENZE.`
            }),
            signal: AbortSignal.timeout(10000)
          });
          return response.ok;
        } catch { return false; }
      }));
      notified += results.filter(Boolean).length;
      failed += results.filter((ok) => !ok).length;
    }
    if (failed) {
      await redis.del(`xperienze:profile:event-notified:${eventId}`);
      return jsonResponse({ notified, configured: true, error: "Some subscriber messages could not be delivered; retry is available." }, 502);
    }
    return jsonResponse({ notified, configured: true });
  }

  if (request.method === "GET" && url.searchParams.has("list")) {
    const user = await verifyToken(request);
    if (!user) return jsonResponse({ error: "Sign in to view your followed profiles and subscriptions." }, 401);
    const kind = url.searchParams.get("list") === "subscriptions" ? "subscribe" : "follow";
    const ids = await redis.smembers(`xperienze:user:${user.uid}:${kind}`);
    return jsonResponse({ profileIds: ids });
  }

  if (!profileId) return jsonResponse({ error: "Profile ID is required." }, 400);
  if (!await profileExists(profileId)) return jsonResponse({ error: "Profile not found." }, 404);
  const user = await verifyToken(request);
  if (request.method === "GET") {
    const result = await counts(redis, profileId);
    if (user) {
      const [following, subscribed] = await Promise.all([
        redis.sismember(`xperienze:profile:${profileId}:follow`, user.uid),
        redis.sismember(`xperienze:profile:${profileId}:subscribe`, user.uid)
      ]);
      result.following = Boolean(following);
      result.subscribed = Boolean(subscribed);
      if (subscribed) {
        try {
          const preferences = JSON.parse(await redis.hget(`xperienze:profile:${profileId}:subscriber-email`, user.uid) || "null");
          result.notifications = preferences?.notifications !== false;
        } catch { result.notifications = true; }
      }
    } else {
      result.following = false;
      result.subscribed = false;
    }
    return jsonResponse(result);
  }
  if (!user) return jsonResponse({ error: "Sign in with Google to follow or subscribe to a profile." }, 401);
  if (user.uid === profileId) return jsonResponse({ error: "You cannot follow or subscribe to your own profile." }, 400);

  if (["follow", "unfollow", "subscribe", "unsubscribe"].includes(action)) {
    const kind = action === "follow" || action === "unfollow" ? "follow" : "subscribe";
    const add = action === "follow" || action === "subscribe";
    const profileKeys = keys(profileId, user.uid, kind);
    const subscriberEmail = kind === "subscribe" ? JSON.stringify({ email: user.email, notifications: input.notifications !== false }) : "";
    const resultCount = await redis.eval(FOLLOW_SCRIPT, profileKeys, [add ? "1" : "0", user.uid, profileId, kind, subscriberEmail]);
    const allCounts = await counts(redis, profileId);
    allCounts.following = Boolean(await redis.sismember(profileKeys[0], user.uid));
    allCounts.subscribed = Boolean(await redis.sismember(keys(profileId, user.uid, "subscribe")[0], user.uid));
    allCounts.changedCount = Number(resultCount) || 0;
    return jsonResponse(allCounts);
  }

  if (action === "notification-preference") {
    const subscribed = await redis.sismember(`xperienze:profile:${profileId}:subscribe`, user.uid);
    if (!subscribed) return jsonResponse({ error: "Subscribe to this profile before changing notification preferences." }, 409);
    await redis.hset(`xperienze:profile:${profileId}:subscriber-email`, { [user.uid]: JSON.stringify({ email: user.email, notifications: input.notifications === true }) });
    return jsonResponse({ notifications: input.notifications === true });
  }
  return jsonResponse({ error: "Unknown profile relationship action." }, 400);
}

export default async function handler(request) {
  if (request.method === "OPTIONS") return corsPreflight(request);
  try { return withCors(request, await handle(request)); }
  catch (error) {
    console.error("Profile relationship request failed", { name: error?.name || "Error" });
    return withCors(request, jsonResponse({ error: "Profile service is temporarily unavailable." }, 503));
  }
}
