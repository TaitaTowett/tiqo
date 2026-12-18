import { h, replaceChildren } from "../dom.js";
import { initials, money, dateLabel } from "../format.js";
import { getData, completedTransactions } from "../store.js";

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
}
