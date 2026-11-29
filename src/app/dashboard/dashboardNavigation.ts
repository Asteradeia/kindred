export interface DashboardNavItem {
  label: string;
  href: string;
  icon: string;
  description: string;
  shortcutHref?: string;
  shortcutLabel?: string;
}

export interface DashboardNavGroup {
  label: string;
  items: DashboardNavItem[];
}

export const DASHBOARD_NAV_GROUPS: DashboardNavGroup[] = [
  {
    label: "Workspace",
    items: [
      {
        label: "Overview",
        href: "/dashboard",
        icon: "⌂",
        description: "A summary of your creative workspace.",
      },
    ],
  },
  {
    label: "Manage",
    items: [
      {
        label: "Products",
        href: "/dashboard/products",
        icon: "▧",
        description: "Manage the products you offer to the community.",
      },
      {
        label: "Commissions",
        href: "/dashboard/commissions",
        icon: "✦",
        description: "Manage the services you offer and commission requests.",
        shortcutHref: "/commissions",
        shortcutLabel: "Browse commission listings",
      },
      {
        label: "Projects",
        href: "/dashboard/projects",
        icon: "◇",
        description: "Organise your creative projects and milestones.",
      },
    ],
  },
  {
    label: "Content",
    items: [
      {
        label: "Drafts",
        href: "/dashboard/drafts",
        icon: "✎",
        description: "Continue working on saved, unpublished content.",
      },
      {
        label: "Published",
        href: "/dashboard/published",
        icon: "◉",
        description: "View the work you have shared with the community.",
      },
      {
        label: "Archive",
        href: "/dashboard/archive",
        icon: "▤",
        description: "Keep inactive work and restore it when you are ready.",
      },
    ],
  },
  {
    label: "Organisation",
    items: [
      {
        label: "Calendar",
        href: "/dashboard/calendar",
        icon: "▦",
        description: "Keep track of creative deadlines and dates.",
      },
      {
        label: "Followers",
        href: "/dashboard/followers",
        icon: "♡",
        description: "Approve follow requests and manage your followers.",
      },
      {
        label: "Notifications",
        href: "/dashboard/notifications",
        icon: "♡",
        description: "Review activity and updates from Kindred.",
        shortcutHref: "/notifications",
        shortcutLabel: "Open notifications",
      },
    ],
  },
  {
    label: "Preferences",
    items: [
      {
        label: "Settings",
        href: "/dashboard/settings",
        icon: "⚙",
        description: "Manage your account and profile preferences.",
        shortcutHref: "/settings",
        shortcutLabel: "Open account settings",
      },
    ],
  },
];

export function getDashboardNavItem(section: string): DashboardNavItem | undefined {
  return DASHBOARD_NAV_GROUPS.flatMap((group) => group.items).find(
    (item) => item.href === `/dashboard/${section}`,
  );
}
