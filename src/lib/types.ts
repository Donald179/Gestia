export type Role = "owner" | "admin" | "manager" | "cashier" | "employee";

export interface Organization {
  id: string;
  name: string;
  business_type: string | null;
  currency: string;
  timezone: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  tax_id: string | null;
  default_tax_rate: number;
}

export interface Profile {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  current_organization_id: string | null;
}

export interface Membership {
  id: string;
  organization_id: string;
  user_id: string;
  role: Role;
  organizations: Organization;
}

export interface Category { id: string; name: string; type: string }

export interface Customer {
  id: string; name: string; customer_type: string; email: string | null; phone: string | null;
  address: string | null; city: string | null; tax_id: string | null; notes: string | null; created_at: string;
}

export interface Supplier {
  id: string; name: string; contact_name: string | null; email: string | null; phone: string | null;
  address: string | null; notes: string | null; created_at: string;
}

export interface Product {
  id: string; name: string; sku: string | null; description: string | null; unit: string;
  purchase_price: number; selling_price: number; quantity: number; min_stock: number; is_active: boolean;
  category_id: string | null; categories?: { name: string } | null; created_at: string;
}

export interface Service {
  id: string; name: string; description: string | null; price: number; estimated_duration: string | null;
  is_active: boolean; category_id: string | null; categories?: { name: string } | null;
}

export interface DocItem {
  item_type: "product" | "service" | "custom";
  product_id?: string | null;
  service_id?: string | null;
  description: string;
  quantity: number;
  unit_price: number;
}

/** Rôles autorisés par action (miroir des politiques RLS, côté UI uniquement) */
export const PERMS = {
  manageCatalog: ["owner", "admin", "manager"] as Role[],
  sell: ["owner", "admin", "manager", "cashier"] as Role[],
  manageCustomers: ["owner", "admin", "manager", "cashier"] as Role[],
  deleteRecords: ["owner", "admin", "manager"] as Role[],
  manageMembers: ["owner", "admin"] as Role[],
  finance: ["owner", "admin", "manager", "cashier"] as Role[],
  purchases: ["owner", "admin", "manager"] as Role[],
};
