"use client";

import { systemStyle } from "@/components/portal/system-style";
import { Checkbox } from "@/components/ui/checkbox";
import {
  countSelectedModules,
  isSystemFullySelected,
  toggleModule,
  toggleSystem,
  type SelectableSystem,
} from "@/lib/admin/module-selection";
import { allowedSystems, isModuleAllowed } from "@/lib/admin/role-system-access";
import { cn } from "@/lib/utils/cn";
import { moduleLabel, sortModules, uiLabel } from "@/lib/utils/ui-label";

type ModuleAccessMatrixProps = {
  systems: SelectableSystem[];
  selected: string[];
  setSelected: (next: (current: string[]) => string[]) => void;
  /** Figma lays Modules out 200px wide on Add new user and 150px wide in the Edit access dialog. */
  density?: "page" | "dialog";
  /** The chosen Role's stored name: Systems and Modules it may not hold are disabled. */
  roleName?: string | null;
};

/**
 * Figma "modules/<System>" cards: Module checkboxes grouped by System, each with a
 * count and a Select all that shows a dash when only some are ticked. Posts as `moduleIds`.
 */
export function ModuleAccessMatrix({ systems, selected, setSelected, density = "page", roleName = null }: ModuleAccessMatrixProps) {
  const isDialog = density === "dialog";
  const allowed = allowedSystems(roleName, systems);

  return (
    <div className={cn("grid md:grid-cols-2", isDialog ? "gap-3" : "gap-4")}>
      {/* A System with no Modules (Ecommerce today) has nothing to grant, so it gets no empty "0 of 0" card. */}
      {systems.map((system, index) => ({ system, selectable: allowed[index] })).filter(({ system }) => system.modules.length > 0).map(({ system, selectable }) => {
        const style = systemStyle(system.iconName ?? null);
        const Icon = style.icon;
        const count = countSelectedModules(system, selected);
        // Select all covers only the Modules this Role may hold.
        const isLocked = selectable.modules.length === 0;
        const selectableCount = countSelectedModules(selectable, selected);
        const isFull = isSystemFullySelected(selectable, selected);

        return (
          <fieldset
            className={cn("min-w-0 overflow-hidden rounded-[10px] border border-panel-border bg-surface leading-[normal]", isLocked && "opacity-50")}
            disabled={isLocked}
            key={system.id}
          >
            <legend className="sr-only">{uiLabel(system.name)}</legend>
            <div className="flex items-center gap-2.5 border-b border-table-divider bg-dialog-footer px-3.5 py-3">
              <span className={cn("flex size-7.5 shrink-0 items-center justify-center rounded-lg", style.tile)}>
                <Icon aria-hidden="true" className={cn("size-4", style.accent)} />
              </span>
              <span aria-hidden="true" className="min-w-0 flex-1 text-[15px] font-semibold text-foreground">
                {uiLabel(system.name)}
              </span>
              <span className="text-xs font-medium whitespace-nowrap text-on-surface-variant">
                {count} of {system.modules.length}
              </span>
              <label className="flex items-center gap-2 text-[13px] font-medium whitespace-nowrap text-nav-foreground">
                <Checkbox
                  checked={isFull}
                  disabled={isLocked}
                  indeterminate={selectableCount > 0 && !isFull}
                  onChange={() => setSelected((current) => toggleSystem(selectable, current))}
                />
                Select all
              </label>
            </div>
            {isLocked ? (
              <p className="px-3.5 pt-3 text-xs text-on-surface-variant">Not available for this role.</p>
            ) : null}
            <div className="flex flex-wrap gap-x-3 gap-y-2.5 px-3.5 pt-3 pb-3.5">
              {sortModules(system.name, system.modules).map((module) => {
                const isAllowed = isModuleAllowed(roleName, system.name, module.name);
                return (
                  <label
                    className={cn(
                      "flex items-start gap-2.5 text-sm leading-[normal] text-nav-foreground has-checked:text-foreground",
                      !isAllowed && "text-on-surface-variant opacity-60",
                      isDialog ? "w-37.5" : "w-50",
                    )}
                    key={module.id}
                  >
                    <Checkbox
                      checked={isAllowed && selected.includes(module.id)}
                      disabled={!isAllowed}
                      name="moduleIds"
                      onChange={() => setSelected((current) => toggleModule(current, module.id))}
                      value={module.id}
                    />
                    {moduleLabel(system.name, module.name)}
                  </label>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}
