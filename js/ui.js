const TOAST_DURATION_MS = 3600;
let toastTimer = 0;

export function toast(message) {
  const node = document.getElementById("toast");
  if (!node) return;
  node.textContent = message;
  node.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("visible"), TOAST_DURATION_MS);
}
