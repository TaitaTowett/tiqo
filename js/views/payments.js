import { h, replaceChildren } from "../dom.js";
import { initials } from "../format.js";
import { getData } from "../store.js";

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
    connections.length
      ? connections.map(connectionRow)
      : h("p", { class: "empty", text: "No payment connections yet." })
  );
}
