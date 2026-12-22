import { h, replaceChildren } from "../dom.js";
import { initials, money, dateLabel } from "../format.js";
import { getData, completedTransactions } from "../store.js";
import { getOrganizerIdToken, requireOrganizer } from "../auth.js";
import { toast } from "../ui.js";
import { paymentApiBaseUrl } from "../../firebase-config.js";

const WITHDRAWAL_API = `${paymentApiBaseUrl.replace(/\/+$/, "")}/api/organizer-withdrawal`;
const PAYMENT_READY_API = `${paymentApiBaseUrl.replace(/\/+$/, "")}/api/payhero-ready`;
let withdrawalRefreshTimer = null;

export async function checkPayHeroReadiness() {
  const button = document.querySelector('[data-pos-action="mpesa"]');
  const row = button?.closest(".pay");
  const state = row?.querySelector(".pay-state");
  if (button) { button.disabled = true; button.textContent = "Checking…"; }
  if (state) { state.classList.add("pending"); state.lastChild.textContent = "Checking"; }
  try {
    const response = await fetch(PAYMENT_READY_API, { headers: { Accept: "application/json" }, cache: "no-store" });
    const result = await response.json();
    if (!response.ok || result.ready !== true) {
      const message = result.error || "PayHero is not ready for live payments yet.";
      if (state) { state.classList.add("pending"); state.lastChild.textContent = "Setup needed"; }
      if (button) { button.disabled = false; button.textContent = "Check setup"; }
      toast(message);
      return false;
    }
    if (state) { state.classList.remove("pending"); state.lastChild.textContent = "Live"; }
    if (button) { button.disabled = false; button.textContent = "Details"; }
    toast("PayHero is connected and ready for live payments.");
    return true;
  } catch {
    if (state) { state.classList.add("pending"); state.lastChild.textContent = "Offline"; }
    if (button) { button.disabled = false; button.textContent = "Retry connection"; }
    toast("Could not reach the XPERIENZE payment backend. Try again shortly.");
    return false;
  }
}

function mpesaCard() {
  const last = [...completedTransactions()].reverse().find((transaction) => transaction.method === "M-Pesa");
  const connected = getData().pos.some((connection) => connection.status === "Connected");
  return h("article", { class: "pay" },
    h("span", { class: "pay-mark", text: connected ? "MP" : "–" }),
    h("div", { class: "pay-main" },
      h("span", { class: "pay-name", text: "M-Pesa (PayHero)" }),
      h("span", { class: "pay-provider", text: last ? `Last: ${money(last.amount)} · ${dateLabel(last.date, { day: "numeric", month: "short" })}` : "No M-Pesa sales yet" })
    ),
    h("span", { class: `pay-state${connected ? "" : " pending"}` },
      h("i"),
      connected ? "Live" : "Pending setup"
    ),
    h("button", { class: "link", type: "button", dataset: { posAction: "mpesa" } },
      connected ? "Details" : "Setup needed"
    )
  );
}

function connectionRow(connection) {
  const connected = connection.status === "Connected";
  return h("article", { class: "pay" },
    h("span", { class: "pay-mark", text: connection.initials || initials(connection.provider) }),
    h("div", { class: "pay-main" },
      h("span", { class: "pay-name", text: connection.name }),
      h("span", { class: "pay-provider", text: connection.provider })
    ),
    h("span", { class: `pay-state${connected ? "" : " pending"}` },
      h("i"),
      connected ? "Connected" : "Pending"
    ),
    h("button", { class: "link", type: "button", dataset: { posAction: connection.id } },
      connected ? "Details" : "Review"
    )
  );
}

export function renderPayments() {
  const connections = getData().pos;
  replaceChildren(
    document.getElementById("payments-list"),
    [mpesaCard(), ...(connections.length ? connections.map(connectionRow) : [h("p", { class: "empty", text: "No payment connections yet." })])]
  );
  renderWithdrawalPanel();
}

function renderWithdrawalPanel() {
  const root = document.getElementById("withdrawal-panel");
  if (!root) return;
  const amount = h("input", { class: "input", id: "withdrawal-amount", type: "number", min: "100", step: "100", placeholder: "e.g. 5000", required: true });
  const channel = h("input", { type: "hidden", id: "withdrawal-channel", value: "mpesa" });
  const channelChoices = h("div", { class: "withdrawal-channel-choices", role: "radiogroup", "aria-label": "Payout channel" },
    ...[
      ["mpesa", "M-Pesa", "Send payout to a mobile number", "M"],
      ["bank", "Bank transfer", "Send payout to a bank account", "B"],
      ["till", "M-Pesa till", "Send payout to a business till", "T"]
    ].map(([value, title, description, mark]) => h("button", {
      class: `withdrawal-channel-card${value === "mpesa" ? " selected" : ""}`,
      type: "button",
      role: "radio",
      "aria-checked": value === "mpesa" ? "true" : "false",
      dataset: { withdrawalChannel: value }
    }, h("span", { class: "withdrawal-channel-mark", text: mark }), h("strong", { text: title }), h("small", { text: description })))
  );
  const phone = h("input", { class: "input", id: "withdrawal-phone", type: "tel", inputmode: "tel", placeholder: "0712 345 678", required: true });
  const bankName = h("input", { class: "input", id: "withdrawal-bank-name", type: "text", maxlength: "80", placeholder: "Bank name", required: true });
  const accountName = h("input", { class: "input", id: "withdrawal-account-name", type: "text", maxlength: "100", placeholder: "Account holder name", required: true });
  const accountNumber = h("input", { class: "input", id: "withdrawal-account-number", type: "text", maxlength: "40", placeholder: "Account number", required: true });
  const tillNumber = h("input", { class: "input", id: "withdrawal-till-number", type: "text", inputmode: "numeric", maxlength: "8", placeholder: "Till number", required: true });
  const tillName = h("input", { class: "input", id: "withdrawal-till-name", type: "text", maxlength: "80", placeholder: "Business name", required: true });
  const bankFields = h("div", { class: "withdrawal-fields", id: "withdrawal-bank-fields", hidden: true },
    h("label", { class: "field" }, "Bank", bankName),
    h("label", { class: "field" }, "Account name", accountName),
    h("label", { class: "field" }, "Account number", accountNumber)
  );
  const tillFields = h("div", { class: "withdrawal-fields", id: "withdrawal-till-fields", hidden: true },
    h("label", { class: "field" }, "Till number", tillNumber),
    h("label", { class: "field" }, "Business name", tillName)
  );
  replaceChildren(root,
    h("div", { class: "withdrawal-head" },
      h("div", {}, h("p", { class: "kicker", text: "Organizer settlement" }), h("h2", { text: "Withdraw earnings" })),
      h("strong", { class: "withdrawal-balance", id: "withdrawal-balance", text: "KES —" })
    ),
    h("p", { class: "lead", text: "Choose M-Pesa, bank, or till details for your payout. XPERIENZE retains a 5% service fee. Payouts are sent after the platform processes the request." }),
    h("p", { class: "note", text: "Your available balance refreshes automatically while this page is open." }),
    h("form", { class: "withdrawal-form", id: "withdrawal-form" },
      h("label", { class: "field" }, "Amount to withdraw (KES)", amount),
      h("fieldset", { class: "withdrawal-channel-field" }, h("legend", { text: "Choose a payout channel" }), channelChoices, channel),
      h("div", { class: "withdrawal-fields", id: "withdrawal-mpesa-fields" }, h("label", { class: "field" }, "M-Pesa number", phone)),
      bankFields,
      tillFields,
      h("div", { class: "withdrawal-fee" },
        h("span", { text: "XPERIENZE service fee (5%)" }), h("strong", { id: "withdrawal-fee", text: "KES 0" }),
        h("span", { text: "Estimated organizer payout" }), h("strong", { id: "withdrawal-net", text: "KES 0" })
      ),
      h("button", { class: "primary", type: "submit", text: "Request withdrawal" }),
      h("p", { class: "note", id: "withdrawal-note", role: "status", ariaLive: "polite" })
    ),
    h("div", { class: "withdrawal-history", id: "withdrawal-history" }, h("h3", { text: "Recent requests" }), h("p", { class: "empty", text: "Sign in to view your organizer balance." }))
  );

  const form = document.getElementById("withdrawal-form");
  const channelInput = document.getElementById("withdrawal-channel");
  const amountInput = document.getElementById("withdrawal-amount");
  form.querySelectorAll("[data-withdrawal-channel]").forEach((choice) => choice.addEventListener("click", () => {
    channelInput.value = choice.dataset.withdrawalChannel;
    form.querySelectorAll("[data-withdrawal-channel]").forEach((item) => {
      const selected = item === choice;
      item.classList.toggle("selected", selected);
      item.setAttribute("aria-checked", String(selected));
    });
    channelInput.dispatchEvent(new Event("change"));
  }));
  const updateEstimate = () => {
    const gross = Math.max(0, Number(amountInput.value) || 0);
    const fee = Math.round(gross * 500 / 10000);
    document.getElementById("withdrawal-fee").textContent = money(fee);
    document.getElementById("withdrawal-net").textContent = money(Math.max(0, gross - fee));
  };
  amountInput.addEventListener("input", updateEstimate);
  channelInput.addEventListener("change", () => {
    const selected = channelInput.value;
    const isMpesa = selected === "mpesa";
    const isBank = selected === "bank";
    document.getElementById("withdrawal-mpesa-fields").hidden = !isMpesa;
    bankFields.hidden = !isBank;
    tillFields.hidden = selected !== "till";
    phone.required = isMpesa;
    bankName.required = isBank;
    accountName.required = isBank;
    accountNumber.required = isBank;
    tillNumber.required = selected === "till";
    tillName.required = selected === "till";
  });
  channelInput.dispatchEvent(new Event("change"));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const token = await getOrganizerIdToken();
    if (!token) {
      requireOrganizer(() => loadWithdrawalWallet());
      document.getElementById("withdrawal-note").textContent = "Sign in with your organizer account to request a withdrawal.";
      return;
    }
    const payload = {
      amount: Number(amountInput.value),
      channel: channelInput.value,
      phone: phone.value,
      bankName: bankName.value,
      accountName: accountName.value,
      accountNumber: accountNumber.value,
      tillNumber: tillNumber.value,
      tillName: tillName.value
    };
    const button = form.querySelector("button[type=submit]");
    const note = document.getElementById("withdrawal-note");
    button.disabled = true;
    note.textContent = "Submitting withdrawal request…";
    try {
      const response = await fetch(WITHDRAWAL_API, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      note.textContent = response.ok ? `${result.message} Payout after fee: ${money(result.request.netAmount)}.` : (result.error || "Could not submit the request.");
      if (response.ok) {
        form.reset();
        form.querySelector('[data-withdrawal-channel="mpesa"]')?.click();
        channelInput.dispatchEvent(new Event("change"));
        updateEstimate();
        await loadWithdrawalWallet();
      }
    } catch {
      note.textContent = "Could not reach the withdrawal service. Try again.";
    } finally {
      button.disabled = false;
    }
  });
  document.getElementById("withdrawal-history").addEventListener("click", (event) => {
    if (event.target.closest("[data-withdraw-signin]")) requireOrganizer(() => loadWithdrawalWallet());
  });
  void loadWithdrawalWallet();
  if (withdrawalRefreshTimer) window.clearInterval(withdrawalRefreshTimer);
  withdrawalRefreshTimer = window.setInterval(() => {
    const panel = document.getElementById("withdrawal-panel");
    if (!document.hidden && panel?.closest(".page.active")) void loadWithdrawalWallet();
  }, 15000);
}

async function loadWithdrawalWallet() {
  const balanceNode = document.getElementById("withdrawal-balance");
  const history = document.getElementById("withdrawal-history");
  if (!balanceNode || !history) return;
  const token = await getOrganizerIdToken();
  if (!token) {
    balanceNode.textContent = "Sign in required";
    replaceChildren(history, h("h3", { text: "Recent requests" }), h("p", { class: "empty", text: "Sign in with your organizer account to view earnings and withdrawals." }), h("button", { class: "ghost", type: "button", dataset: { withdrawSignin: "true" }, text: "Organizer sign in" }));
    return;
  }
  try {
    const response = await fetch(WITHDRAWAL_API, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Withdrawal balance could not be loaded.");
    balanceNode.textContent = money(result.availableBalance);
    replaceChildren(history, h("h3", { text: "Recent requests" }), ...(result.requests.length ? result.requests.map((request) => h("article", { class: "withdrawal-request" },
      h("span", { text: request.id }),
      h("span", { text: `${request.channel === "mpesa" ? "M-Pesa" : request.channel === "bank" ? "Bank transfer" : "M-Pesa till"} · ${request.status.replaceAll("_", " ")}` }),
      h("strong", { text: `${money(request.grossAmount)} gross · ${money(request.netAmount)} payout` })
    )) : [h("p", { class: "empty", text: "No withdrawal requests yet." })]));
  } catch (error) {
    balanceNode.textContent = "Unavailable";
    replaceChildren(history, h("h3", { text: "Recent requests" }), h("p", { class: "empty", text: error.message || "Withdrawal balance could not be loaded." }));
  }
}
