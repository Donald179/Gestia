export const LICENSE_ADMIN_EMAIL = "lamiendonaldo179@gmail.com";

export function licenseDurationLabel(durationDays: number | null) {
  if (durationDays === null) return "—";
  return durationDays === 1 ? "1 jour" : `${durationDays} jours`;
}

export function licenseUserLimitLabel(maxUsers: number | null) {
  if (maxUsers === null) return "—";
  return maxUsers === 2147483647 ? "Illimité" : String(maxUsers);
}

export function isLicenseAdmin(email: string | null | undefined) {
  return email?.trim().toLowerCase() === LICENSE_ADMIN_EMAIL;
}
