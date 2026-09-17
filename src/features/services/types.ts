/**
 * Service-based billing primitives. Backed by the Supabase tables
 * service_categories / services / session_services (see features/services/api.ts).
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

/** Sum of all line totals on a service-based session. */
export function servicesTotal(services?: SessionService[]): number {
  return (services ?? []).reduce((sum, s) => sum + s.lineTotal, 0);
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
