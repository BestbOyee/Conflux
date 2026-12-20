import Link from "next/link";
import { ArrowUpRight, type LucideIcon } from "lucide-react";

interface ModuleNoticeProps {
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  description: string;
  phase: string;
  items: readonly string[];
}

/**
 * Honest notice for sections whose engines are not implemented yet. It shows
 * what is planned and why the section is inactive; it never renders
 * placeholder or invented data.
 */
export function ModuleNotice({ icon: Icon, eyebrow, title, description, phase, items }: ModuleNoticeProps) {
  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <div className="rounded-xl border border-line bg-panel/60 p-6 sm:p-8">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
            <Icon aria-hidden="true" className="h-3.5 w-3.5 text-accent" strokeWidth={1.75} />
            {eyebrow}
            <span className="ml-auto rounded border border-line px-2 py-0.5 font-mono text-[10px] normal-case tracking-normal text-ink-faint">
              {phase}
            </span>
          </div>

          <h2 className="mt-4 text-xl font-semibold tracking-tight text-ink sm:text-2xl">{title}</h2>
          <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-ink-muted">{description}</p>

          <div className="mt-6 border-t border-line pt-5">
            <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
              Planned capabilities
            </div>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {items.map((item) => (
                <li key={item} className="flex items-start gap-2 text-[12px] leading-relaxed text-ink-muted">
                  <span aria-hidden="true" className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent/70" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              href="/simulation"
              className="inline-flex items-center gap-1.5 rounded-md border border-accent/30 bg-accent/10 px-3 py-2 text-[12px] font-medium text-accent-strong transition-colors hover:bg-accent/15"
            >
              Open simulation workspace
              <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Link>
            <span className="text-[11px] text-ink-faint">
              This module is scheduled, not simulated. No placeholder data is shown.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
