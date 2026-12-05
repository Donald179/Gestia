export const LICENSE_ADMIN_EMAIL = "lamiendonaldo179@gmail.com";

export function isLicenseAdmin(email: string | null | undefined) {
  return email?.trim().toLowerCase() === LICENSE_ADMIN_EMAIL;
}
