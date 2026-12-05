export const LICENSE_ADMIN_EMAIL = "lamiendonaldo179@gmail.com";

export const LICENSE_DURATIONS = [
  { value: "14_days", label: "14 jours" },
  { value: "30_days", label: "30 jours" },
  { value: "1_year", label: "1 an" },
] as const;

export type LicenseDurationKey = (typeof LICENSE_DURATIONS)[number]["value"];

export function licenseDurationLabel(duration: LicenseDurationKey | null) {
  return LICENSE_DURATIONS.find((option) => option.value === duration)?.label ?? "—";
}

export function isLicenseAdmin(email: string | null | undefined) {
  return email?.trim().toLowerCase() === LICENSE_ADMIN_EMAIL;
}
