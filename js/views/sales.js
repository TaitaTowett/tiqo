import { h, replaceChildren, text } from "../dom.js";
import { dateLabel, initials, money } from "../format.js";
import { getData, getEvent } from "../store.js";
import { emptyRow } from "./table.js";

const COLUMN_COUNT = 5;
let channelFilter = "all";

export function setChannelFilter(value) {
  channelFilter = value;
  renderSales();
}

function channelMatches(transaction) {
  return channelFilter === "all" || transaction.channel.toLowerCase() === channelFilter;
}

function sumBy(transactions, channel) {
  return transactions
    .filter((transaction) => transaction.channel === channel)
    .reduce((total, transaction) => total + Number(transaction.amount), 0);
}

export function renderSales() {
  const query = document.getElementById("transaction-search").value.trim().toLowerCase();
  const all = [...getData().transactions].sort((a, b) => b.date.localeCompare(a.date));
  const online = sumBy(all, "Online");
  const pos = sumBy(all, "POS");

  text("sales-volume", money(online + pos));
  text("sales-pos", money(pos));

  const rows = all
    .filter((transaction) => {
      if (!channelMatches(transaction)) return false;
      const event = getEvent(transaction.eventId);
      return `${transaction.id} ${transaction.client} ${transaction.phone} ${event?.name || ""}`
        .toLowerCase()
        .includes(query);
    })
    .map((transaction) => {
      const event = getEvent(transaction.eventId);
      return h("tr", {},
        h("td", { class: "cell-main", text: transaction.id }),
        h("td", {},
          h("span", { class: "cell-avatar" },
            h("i", { text: transaction.initials || initials(transaction.client) }),
            transaction.client
          ),
          h("span", { class: "cell-meta", text: transaction.phone })
        ),
        h("td", {},
          h("span", { class: "cell-main", text: event?.name || "Event" }),
          h("span", { class: "cell-meta", text: dateLabel(transaction.date, { day: "numeric", month: "short", year: "numeric" }) })
        ),
        h("td", {},
          h("span", { class: `channel${transaction.channel === "POS" ? " pos" : ""}`,
            text: [transaction.channel, transaction.method].filter(Boolean).join(" · ") })
        ),
        h("td", { class: "num", text: money(transaction.amount) })
      );
    });

  replaceChildren(
    document.getElementById("transactions-table"),
    rows.length ? rows : emptyRow(COLUMN_COUNT, "No sales match that search.")
  );
}
