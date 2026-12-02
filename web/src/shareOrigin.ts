export function shareOrigin(origin: string) {
  return origin === "https://echelon-browser.onrender.com" ? "https://playechelon.org" : origin;
}
