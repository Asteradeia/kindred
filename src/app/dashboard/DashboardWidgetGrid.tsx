"use client";

import Link from "next/link";
import {
  DASHBOARD_WIDGETS,
  type DashboardPreferences,
  type DashboardWidgetId,
} from "@/lib/dashboard/dashboardWidgets";

export default function DashboardWidgetGrid({
  preferences,
  onChange,
  disabled = false,
}: {
  preferences: DashboardPreferences;
  onChange: (preferences: DashboardPreferences) => void;
  disabled?: boolean;
}) {
  function moveWidget(sourceId: DashboardWidgetId, targetId: DashboardWidgetId) {
    const widgetIds = [...preferences.widgetIds];
    const sourceIndex = widgetIds.indexOf(sourceId);
    const targetIndex = widgetIds.indexOf(targetId);
    if (sourceIndex < 0 || targetIndex < 0 || sourceIndex === targetIndex) return;

    const [moved] = widgetIds.splice(sourceIndex, 1);
    widgetIds.splice(targetIndex, 0, moved);
    onChange({ ...preferences, widgetIds });
  }

  function moveBy(index: number, offset: -1 | 1) {
    const targetIndex = index + offset;
    if (targetIndex < 0 || targetIndex >= preferences.widgetIds.length) return;
    moveWidget(preferences.widgetIds[index], preferences.widgetIds[targetIndex]);
  }

  function toggleWidth(id: DashboardWidgetId) {
    const wideWidgetIds = preferences.wideWidgetIds.includes(id)
      ? preferences.wideWidgetIds.filter((widgetId) => widgetId !== id)
      : [...preferences.wideWidgetIds, id];
    onChange({ ...preferences, wideWidgetIds });
  }

  function removeWidget(id: DashboardWidgetId) {
    onChange({
      ...preferences,
      widgetIds: preferences.widgetIds.filter((widgetId) => widgetId !== id),
      wideWidgetIds: preferences.wideWidgetIds.filter((widgetId) => widgetId !== id),
    });
  }

  function handleDrop(
    event: React.DragEvent<HTMLElement>,
    targetId: DashboardWidgetId,
  ) {
    event.preventDefault();
    if (disabled) return;
    const sourceId = event.dataTransfer.getData("text/plain");
    if (DASHBOARD_WIDGETS.some((widget) => widget.id === sourceId)) {
      moveWidget(sourceId as DashboardWidgetId, targetId);
    }
  }

  if (preferences.widgetIds.length === 0) {
    return (
      <div className="min-w-0 rounded-3xl border border-dashed border-[#dcd2e2] bg-white px-6 py-10 text-center">
        <p className="font-serif text-xl text-[#59406f]">Your overview is clear</p>
        <p className="mt-2 text-sm text-[#827a89]">Add a widget below whenever you are ready.</p>
      </div>
    );
  }

  return (
    <section aria-label="Overview widgets" className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
      {preferences.widgetIds.map((id, index) => {
        const widget = DASHBOARD_WIDGETS.find((candidate) => candidate.id === id);
        if (!widget) return null;
        const isWide = preferences.wideWidgetIds.includes(id);

        return (
          <article
            key={widget.id}
            onDragOver={(event) => {
              if (!disabled) event.preventDefault();
            }}
            onDrop={(event) => handleDrop(event, widget.id)}
            className={`min-w-0 rounded-3xl border border-[#e9e3eb] bg-white p-5 shadow-sm shadow-[#30283a]/[0.02] ${
              isWide ? "lg:col-span-2" : ""
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#eee8f2] font-serif text-xl text-[#75558c]"
                >
                  {widget.kind === "stat" ? "◈" : widget.id === "drafts" ? "✎" : "◷"}
                </span>
                <div className="min-w-0">
                  <h2 className="break-words font-serif text-xl text-[#30283a]">{widget.title}</h2>
                  <p className="mt-1 text-xs leading-5 text-[#827a89]">{widget.description}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  draggable={!disabled}
                  disabled={disabled}
                  onDragStart={(event) => {
                    event.dataTransfer.setData("text/plain", widget.id);
                    event.dataTransfer.effectAllowed = "move";
                  }}
                  title="Drag to reorder. You can also use the move buttons."
                  aria-label={`Drag ${widget.title} to reorder`}
                  className="h-9 w-9 rounded-xl text-lg text-[#75558c] hover:bg-[#f7f3f8]"
                >
                  ⋮⋮
                </button>
                <button
                  type="button"
                  onClick={() => moveBy(index, -1)}
                  disabled={disabled || index === 0}
                  aria-label={`Move ${widget.title} earlier`}
                  title="Move earlier"
                  className="h-9 w-9 rounded-xl text-lg text-[#75558c] hover:bg-[#f7f3f8] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => moveBy(index, 1)}
                  disabled={disabled || index === preferences.widgetIds.length - 1}
                  aria-label={`Move ${widget.title} later`}
                  title="Move later"
                  className="h-9 w-9 rounded-xl text-lg text-[#75558c] hover:bg-[#f7f3f8] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  ↓
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleWidth(id)}
                  aria-label={`${isWide ? "Make" : "Make"} ${widget.title} ${isWide ? "compact" : "wide"}`}
                  title={isWide ? "Make compact" : "Make wide"}
                  className="rounded-xl px-2.5 py-2 text-xs font-medium text-[#75558c] hover:bg-[#f7f3f8]"
                >
                  {isWide ? "Compact" : "Wide"}
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => removeWidget(id)}
                  aria-label={`Remove ${widget.title} widget`}
                  title="Remove widget"
                  className="h-9 w-9 rounded-xl text-lg text-[#827a89] hover:bg-red-50 hover:text-red-700"
                >
                  ×
                </button>
              </div>
            </div>

            <div className="mt-5 rounded-2xl bg-[#faf8f5] px-4 py-4">
              {widget.kind === "stat" ? (
                <>
                  <p className="font-serif text-3xl text-[#59406f]">—</p>
                  <p className="mt-1 text-sm leading-6 text-[#827a89]">{widget.emptyMessage}</p>
                </>
              ) : (
                <p className="text-sm leading-6 text-[#827a89]">{widget.emptyMessage}</p>
              )}
              <Link
                href={widget.href}
                className="mt-3 inline-flex text-sm font-medium text-[#75558c] hover:underline"
              >
                {widget.linkLabel} <span aria-hidden="true" className="ml-1">→</span>
              </Link>
            </div>
          </article>
        );
      })}
    </section>
  );
}
