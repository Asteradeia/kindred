"use client";

import {
  DASHBOARD_WIDGETS,
  type DashboardWidgetId,
} from "@/lib/dashboard/dashboardWidgets";

export default function WidgetLibrary({
  widgetIds,
  onAdd,
  disabled = false,
}: {
  widgetIds: DashboardWidgetId[];
  onAdd: (id: DashboardWidgetId) => void;
  disabled?: boolean;
}) {
  const availableWidgets = DASHBOARD_WIDGETS.filter(
    (widget) => !widgetIds.includes(widget.id),
  );

  return (
    <section aria-labelledby="widget-library-title" className="mt-7">
      <div className="mb-4">
        <h2 id="widget-library-title" className="font-serif text-2xl text-[#30283a]">
          Widget library
        </h2>
        <p className="mt-1 text-sm text-[#827a89]">Choose what you would like to see on your overview.</p>
      </div>
      {availableWidgets.length === 0 ? (
        <p className="rounded-2xl border border-[#e9e3eb] bg-white px-4 py-4 text-sm text-[#827a89]">
          All available widgets are on your overview.
        </p>
      ) : (
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {availableWidgets.map((widget) => (
            <article key={widget.id} className="min-w-0 rounded-2xl border border-[#e9e3eb] bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="break-words text-sm font-medium text-[#59406f]">{widget.title}</h3>
                  <p className="mt-1 text-xs leading-5 text-[#827a89]">{widget.description}</p>
                </div>
                <span aria-hidden="true" className="text-lg text-[#9277a8]">{widget.kind === "stat" ? "◈" : "✦"}</span>
              </div>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onAdd(widget.id)}
                className="mt-4 min-h-10 rounded-full border border-[#dcd2e2] px-4 text-sm font-medium text-[#75558c] transition hover:bg-[#f7f3f8]"
              >
                Add widget
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
