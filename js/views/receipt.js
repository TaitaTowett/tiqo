import { h, replaceChildren, text } from "../dom.js";
import { dateLabel, money } from "../format.js";
import { getEvent, getSaleByReceipt, markReceiptSent, markReceiptUsed, receiptValid } from "../store.js";
import { qrDataUrl } from "../qr.js";
import { toast } from "../ui.js";

let receiptOpen = false;

function dialog(id) {
  return document.getElementById(id);
}

function openDialog(id) {
  const node = dialog(id);
  if (node && !node.open) node.showModal();
}

function closeDialog(id) {
  const node = dialog(id);
  if (node?.open) node.close();
}

function receiptPayload(sale) {
  const event = getEvent(sale.eventId);
  return [
    "tiqo:receipt",
    sale.receiptCode || sale.id,
    event ? event.id : "unknown",
    sale.ticketTierId || "regular",
    String(sale.quantity || 1),
    sale.phone || ""
  ].join("|");
}

export function showReceipt(sale) {
  const event = getEvent(sale.eventId);
  const dialog = document.getElementById("receipt-dialog");
  const qrImage = document.getElementById("receipt-qr");
  const codeNode = document.getElementById("receipt-code");
  const eventNode = document.getElementById("receipt-event");
  const tierNode = document.getElementById("receipt-tier");
  const qtyNode = document.getElementById("receipt-qty");
  const phoneNode = document.getElementById("receipt-phone");
  const totalNode = document.getElementById("receipt-total");
  const statusNode = document.getElementById("receipt-status");
  const sendBtn = document.getElementById("receipt-send");
  const validateBtn = document.getElementById("receipt-validate");
  const validateInput = document.getElementById("receipt-validate-input");
  const validateResult = document.getElementById("receipt-validate-result");
  if (!dialog) return;

  text("receipt-code", sale.receiptCode || sale.id);
  text("receipt-event", event ? event.name : "Event");
  text("receipt-tier", `${sale.ticketTierName || "Regular"} · ${money(sale.ticketTierPrice || sale.price || 0)}`);
  text("receipt-qty", String(sale.quantity || 1));
  text("receipt-phone", sale.phone || "—");
  text("receipt-total", money(sale.amount || 0));
  text("receipt-status", sale.receiptUsed ? "Already validated" : "Valid");
  const payload = receiptPayload(sale);
  if (qrImage) qrImage.src = qrDataUrl(payload, 220);
  if (codeNode) codeNode.textContent = sale.receiptCode || sale.id;

  if (sendBtn) {
    sendBtn.hidden = Boolean(sale.receiptSent);
    sendBtn.onclick = async () => {
      const marked = markReceiptSent(sale.receiptCode || sale.id);
      if (marked) {
        sendBtn.hidden = true;
        toast(`Receipt sent to ${sale.phone || "the customer's phone"}.`);
      } else {
        toast("Could not record the receipt send.");
      }
    };
  }

  if (validateBtn) {
    validateBtn.onclick = () => {
      const code = String(validateInput ? validateInput.value : "").trim() || (sale.receiptCode || sale.id);
      const valid = receiptValid(code);
      const saleFound = getSaleByReceipt(code);
      if (!saleFound) {
        validateResult.textContent = "Receipt not found.";
        validateResult.style.color = "var(--red)";
        return;
      }
      if (!valid) {
        validateResult.textContent = "Already validated — this ticket has been used.";
        validateResult.style.color = "var(--red)";
        return;
      }
      const marked = markReceiptUsed(code);
      if (marked) {
        validateResult.textContent = `Valid ticket — ${saleFound.ticketTierName || "Ticket"} for ${saleFound.phone}. Marked as used.`;
        validateResult.style.color = "var(--pine)";
        text("receipt-status", "Validated");
      } else {
        validateResult.textContent = "Could not validate the receipt.";
        validateResult.style.color = "var(--red)";
      }
    };
  }

  receiptOpen = true;
  dialog.showModal();
  dialog.addEventListener("close", () => { receiptOpen = false; }, { once: true });
}

export function openReceiptValidator() {
  const dialog = document.getElementById("receipt-dialog");
  const validateInput = document.getElementById("receipt-validate-input");
  const validateResult = document.getElementById("receipt-validate-result");
  const qrImage = document.getElementById("receipt-qr");
  const codeNode = document.getElementById("receipt-code");
  const eventNode = document.getElementById("receipt-event");
  const tierNode = document.getElementById("receipt-tier");
  const qtyNode = document.getElementById("receipt-qty");
  const phoneNode = document.getElementById("receipt-phone");
  const totalNode = document.getElementById("receipt-total");
  const statusNode = document.getElementById("receipt-status");
  if (validateInput) validateInput.value = "";
  if (validateResult) validateResult.textContent = "";
  if (qrImage) qrImage.src = "";
  for (const node of [codeNode, eventNode, tierNode, qtyNode, phoneNode, totalNode, statusNode]) {
    if (node) node.textContent = "—";
  }
  if (statusNode) statusNode.textContent = "—";
  receiptOpen = true;
  dialog.showModal();
  dialog.addEventListener("close", () => { receiptOpen = false; }, { once: true });
}

export function isReceiptOpen() {
  return receiptOpen;
}
