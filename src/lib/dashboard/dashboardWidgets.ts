export const DASHBOARD_WIDGETS = [
  {
    id: "products",
    title: "Products",
    description: "A quick view of the products you manage.",
    emptyMessage: "Products you manage will appear here.",
    href: "/dashboard/products",
    linkLabel: "Go to products",
    kind: "stat",
  },
  {
    id: "orders",
    title: "Orders",
    description: "A quick view of incoming customer requests.",
    emptyMessage: "Your incoming orders will appear here.",
    href: "/dashboard/commissions",
    linkLabel: "View commission requests",
    kind: "stat",
  },
  {
    id: "deadlines",
    title: "Upcoming deadlines",
    description: "Keep important commission and project dates in view.",
    emptyMessage: "Your upcoming dates will appear here.",
    href: "/dashboard/calendar",
    linkLabel: "Go to calendar",
    kind: "activity",
  },
  {
    id: "drafts",
    title: "Recent drafts",
    description: "Return to saved work and continue where you left off.",
    emptyMessage: "Drafts you save will appear here.",
    href: "/dashboard/drafts",
    linkLabel: "Go to drafts",
    kind: "activity",
  },
] as const;

export type DashboardWidgetId = (typeof DASHBOARD_WIDGETS)[number]["id"];

export interface DashboardPreferences {
  version: 1;
  widgetIds: DashboardWidgetId[];
  wideWidgetIds: DashboardWidgetId[];
}

export const DEFAULT_DASHBOARD_PREFERENCES: DashboardPreferences = {
  version: 1,
  widgetIds: ["products", "orders", "deadlines", "drafts"],
  wideWidgetIds: ["deadlines", "drafts"],
};

function isDashboardWidgetId(value: unknown): value is DashboardWidgetId {
  return DASHBOARD_WIDGETS.some((widget) => widget.id === value);
}

export function parseDashboardPreferences(value: unknown): DashboardPreferences | null {
  if (typeof value !== "object" || value === null) return null;

  const data = value as Record<string, unknown>;
  const widgetIds = data.widgetIds;
  const wideWidgetIds = data.wideWidgetIds;
  if (
    data.version !== 1 ||
    !Array.isArray(widgetIds) ||
    !Array.isArray(wideWidgetIds) ||
    !widgetIds.every(isDashboardWidgetId) ||
    !wideWidgetIds.every(isDashboardWidgetId) ||
    widgetIds.length > DASHBOARD_WIDGETS.length ||
    wideWidgetIds.length > DASHBOARD_WIDGETS.length ||
    new Set(widgetIds).size !== widgetIds.length ||
    new Set(wideWidgetIds).size !== wideWidgetIds.length ||
    !wideWidgetIds.every((id) => widgetIds.includes(id))
  ) {
    return null;
  }

  return {
    version: 1,
    widgetIds: [...widgetIds],
    wideWidgetIds: [...wideWidgetIds],
  };
}
