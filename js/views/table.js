import { h } from "../dom.js";

export function emptyRow(colspan, message) {
  return h("tr", {}, h("td", { class: "table-empty", colspan, text: message }));
}
