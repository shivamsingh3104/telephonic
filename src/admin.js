export const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "admin11@gmail.com").toLowerCase();

export function isAdmin(email) {
  return (email || "").toLowerCase() === ADMIN_EMAIL;
}
