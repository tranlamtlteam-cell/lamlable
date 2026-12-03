import { api } from "@/lib/api";

interface CustomerOrderKeys {
  id?: string;
  code?: string;
  phone?: string;
}

async function fetchOrder(keys: CustomerOrderKeys) {
  const { data, error } = await api.functions.invoke("customer-order-lookup", {
    body: {
      order_id: keys.id,
      order_code: keys.code,
      phone: keys.phone,
    },
  });
  if (error) {
    if (error.status === 404) return null;
    throw new Error(error.message);
  }
  return data as { order: any; items: any[] } | null;
}

export function lookupOrderByCodeAndPhone(code: string, phone: string) {
  return fetchOrder({ code, phone });
}

export function lookupOrderByIdAndCode(id: string, code: string) {
  return fetchOrder({ id, code });
}

export function lookupOrderAfterSubmit(id: string, phone: string) {
  return fetchOrder({ id, phone });
}
