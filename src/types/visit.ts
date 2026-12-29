import type { OrderDTO } from "@/lib/order-store";

export interface PhotoDTO {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  isPrimary: boolean;
}

export interface VisitDTO {
  id: string;
  shopName: string;
  category: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  intentLevel: number;
  contactName: string | null;
  contactPhone: string | null;
  notes: string | null;
  salesperson: string | null;
  visitedAt: string;
  createdAt: string;
  updatedAt: string;
  photos: PhotoDTO[];
  order: OrderDTO | null;
}

export function photoUrl(filename: string, variant: "original" | "thumb" = "original"): string {
  return "/api/photos/" + encodeURIComponent(filename) + (variant === "thumb" ? "?thumb=1" : "");
}

export { formatDateTime, toDatetimeLocal } from "@/lib/visit-time";

export interface OverviewPoint {
  id: string;
  shopName: string;
  lat: number;
  lng: number;
  intentLevel: number;
  visitedAt: string;
}
