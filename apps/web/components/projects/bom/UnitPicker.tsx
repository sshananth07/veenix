"use client";

import { useRef, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { normalizeUnit } from "@veenix/shared";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { WORK_UNIT_GROUPS } from "@/lib/types";
import { cn } from "@/lib/utils";

// Radix menu items take focus on hover; preventing it keeps the caret in the search box while typing.
const keepFocus = (e: React.PointerEvent) => e.preventDefault();

/** Looks like a select. Opening it shows a search box that also takes any unit the list doesn't have. */
export function UnitPicker({ id, name, value, onChange }: { id: string; name: string; value: string; onChange: (unit: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const content = useRef<HTMLDivElement>(null);

  const typed = q.trim();
  const needle = typed.toLowerCase();
  const known = typed ? normalizeUnit(typed) : null; // "sqft" finds sq ft
  const groups = WORK_UNIT_GROUPS.map((g) => ({
    ...g,
    units: g.units.filter((u) => !needle || u.value === known || u.value.includes(needle) || u.hint.toLowerCase().includes(needle)),
  })).filter((g) => g.units.length > 0);
  const custom = typed && !known && typed.length <= 20 ? typed : null;

  const pick = (unit: string) => {
    onChange(unit);
    setOpen(false);
  };

  return (
    <>
      <input type="hidden" name={name} value={value} />
      <DropdownMenu
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          setQ("");
          if (o) setTimeout(() => search.current?.focus(), 0);
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            id={id}
            type="button"
            className="flex h-9 w-full items-center justify-between gap-2 whitespace-nowrap rounded-md border border-input bg-background px-3 py-2 text-left text-sm shadow-xs ring-offset-background focus:outline-hidden focus:ring-1 focus:ring-ring"
          >
            <span className={cn("truncate", !value && "text-muted-foreground")}>{value || "Choose or type a unit"}</span>
            <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent ref={content} align="start" className="w-72 p-0">
          <div className="border-b p-2">
            <input
              ref={search}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" || e.key === "Tab") return; // the menu closes itself
                e.stopPropagation(); // letters are a search here, not the menu's jump-to-item
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  content.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
                } else if (e.key === "Enter") {
                  e.preventDefault(); // don't submit the BOM form
                  const first = custom ?? groups[0]?.units[0]?.value;
                  if (first) pick(first);
                }
              }}
              maxLength={20}
              placeholder="Search or type your own unit"
              aria-label="Search or type your own unit"
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <div className="max-h-72 overflow-y-auto p-1">
            {groups.map((g, i) => (
              <div key={g.label}>
                {i > 0 && <DropdownMenuSeparator />}
                <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">{g.label}</DropdownMenuLabel>
                {g.units.map((u) => (
                  <DropdownMenuItem
                    key={u.value}
                    onSelect={() => pick(u.value)}
                    onPointerMove={keepFocus}
                    onPointerLeave={keepFocus}
                    className={cn("flex-col items-start gap-0 hover:bg-accent", u.value === value && "bg-primary/5")}
                  >
                    <span className="font-medium">{u.value}</span>
                    <span className="text-xs text-muted-foreground">{u.hint}</span>
                  </DropdownMenuItem>
                ))}
              </div>
            ))}
            {custom ? (
              <>
                {groups.length > 0 && <DropdownMenuSeparator />}
                <DropdownMenuItem onSelect={() => pick(custom)} onPointerMove={keepFocus} onPointerLeave={keepFocus} className="gap-2 hover:bg-accent">
                  <Plus className="h-4 w-4 text-primary" />
                  <span>
                    Use <span className="font-medium">&quot;{custom}&quot;</span>
                  </span>
                </DropdownMenuItem>
              </>
            ) : (
              !typed && <p className="px-2 pb-1.5 pt-2 text-xs text-muted-foreground">Not listed? Type the unit your vendor quotes in, e.g. trip, layer, panel.</p>
            )}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
