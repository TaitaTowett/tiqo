import { getRedis } from "./storage.mjs";

const RECORD_SETTLEMENT_SCRIPT = `
if redis.call('SET', KEYS[1], '1', 'NX') then
  redis.call('INCRBY', KEYS[2], ARGV[1])
  return 1
end
return 0
`;

export async function recordOrganizerSettlement(record) {
  const organizerId = String(record?.organizerId || "");
  const requestId = String(record?.requestId || "");
  const amount = Number(record?.amount);
  if (!organizerId || !requestId || !Number.isSafeInteger(amount) || amount < 1) {
    throw new Error("Settled payment is missing organizer ledger details.");
  }
  await getRedis().eval(RECORD_SETTLEMENT_SCRIPT, [
    `tiqo-organizer-ledger:settled:${requestId}`,
    `tiqo-organizer-ledger:available:${organizerId}`
  ], [String(amount)]);
}

export function organizerWalletKeys(organizerId) {
  return {
    balance: `tiqo-organizer-ledger:available:${organizerId}`,
    requests: `tiqo-organizer-withdrawals:organizer:${organizerId}`
  };
}
