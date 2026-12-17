import { h, replaceChildren, text } from "../dom.js";
import { dateLabel, initials, money, number } from "../format.js";
import { buildClients } from "../store.js";
import { emptyRow } from "./table.js";

const COLUMN_COUNT = 5;

export function renderPeople() {
  const query = document.getElementById("client-search").value.trim().toLowerCase();
  const clients = buildClients();

  text("client-total", number(clients.length));

  const rows = clients
    .filter((client) => `${client.name} ${client.phone}`.toLowerCase().includes(query))
    .map((client) => h("tr", {},
      h("td", {},
        h("span", { class: "cell-avatar" },
          h("i", { text: initials(client.name) }),
          h("strong", { class: "cell-main", text: client.name })
        )
      ),
      h("td", { text: client.phone }),
      h("td", { class: "num", text: String(client.visits) }),
      h("td", { class: "num", text: money(client.spend) }),
      h("td", { text: dateLabel(client.last, { day: "numeric", month: "short" }) })
    ));

  replaceChildren(
    document.getElementById("clients-table"),
    rows.length ? rows : emptyRow(COLUMN_COUNT, "No attendees match that search.")
  );
}
