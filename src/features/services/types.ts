/**
 * Service-based billing primitives. Local/mock only for now — the Supabase
 * tables (service_categories, services, session_services) are not wired yet.
 */

export interface ServiceCategory {
  id: string;
  name: string;
  sortOrder: number;
}

export interface Service {
  id: string;
  categoryId: string;
  name: string;
  price: number;
  description?: string;
  taxRate?: number;
  estimatedMinutes?: number;
  active: boolean;
  sortOrder: number;
  applicableDeviceTypes?: string[];
}

export interface SessionService {
  id: string;
  serviceId: string;
  serviceName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  addedAt: string;
}

export const MOCK_SERVICE_CATEGORIES: ServiceCategory[] = [
  { id: "cat-hair", name: "Hair", sortOrder: 0 },
  { id: "cat-beard", name: "Beard", sortOrder: 1 },
  { id: "cat-spa", name: "Spa", sortOrder: 2 },
];

export const MOCK_SERVICES: Service[] = [
  { id: "svc-1", categoryId: "cat-hair", name: "Haircut", price: 300, estimatedMinutes: 30, active: true, sortOrder: 0 },
  { id: "svc-2", categoryId: "cat-hair", name: "Hair Color", price: 800, estimatedMinutes: 60, active: true, sortOrder: 1 },
  { id: "svc-3", categoryId: "cat-hair", name: "Hair Wash", price: 100, estimatedMinutes: 10, active: true, sortOrder: 2 },
  { id: "svc-4", categoryId: "cat-beard", name: "Beard Trim", price: 150, estimatedMinutes: 15, active: true, sortOrder: 0 },
  { id: "svc-5", categoryId: "cat-beard", name: "Clean Shave", price: 200, estimatedMinutes: 20, active: true, sortOrder: 1 },
  { id: "svc-6", categoryId: "cat-spa", name: "Face Massage", price: 250, estimatedMinutes: 20, active: true, sortOrder: 0 },
  { id: "svc-7", categoryId: "cat-spa", name: "Head Massage", price: 200, estimatedMinutes: 15, active: true, sortOrder: 1 },
  { id: "svc-8", categoryId: "cat-spa", name: "Full Facial", price: 500, estimatedMinutes: 45, active: true, sortOrder: 2 },
];

/** Sum of all line totals on a service-based session. */
export function servicesTotal(services?: SessionService[]): number {
  return (services ?? []).reduce((sum, s) => sum + s.lineTotal, 0);
}

/** Number of service units (respecting quantity) on a session. */
export function servicesCount(services?: SessionService[]): number {
  return (services ?? []).reduce((sum, s) => sum + s.quantity, 0);
}

/** Adds a service to a session list, incrementing quantity when present. */
export function addServiceLine(list: SessionService[], service: Service): SessionService[] {
  const existing = list.find((l) => l.serviceId === service.id);
  if (existing) {
    return list.map((l) =>
      l.serviceId === service.id
        ? { ...l, quantity: l.quantity + 1, lineTotal: l.unitPrice * (l.quantity + 1) }
        : l,
    );
  }
  return [
    ...list,
    {
      id: `ss-${Date.now()}-${service.id}`,
      serviceId: service.id,
      serviceName: service.name,
      unitPrice: service.price,
      quantity: 1,
      lineTotal: service.price,
      addedAt: new Date().toISOString(),
    },
  ];
}

/** Active services applicable to a device type (blank list means all). */
export function applicableServices(services: Service[], deviceType?: string): Service[] {
  return services.filter(
    (s) =>
      s.active &&
      (!s.applicableDeviceTypes ||
        s.applicableDeviceTypes.length === 0 ||
        !deviceType ||
        s.applicableDeviceTypes.includes(deviceType)),
  );
}
