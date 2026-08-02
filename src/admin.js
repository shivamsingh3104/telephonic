import { ADMIN_EMAIL } from "./config.js";

export function isAdmin(email) {
  return (email || "").toLowerCase() === ADMIN_EMAIL;
}
