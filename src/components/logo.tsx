import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-10", className)} aria-hidden="true">
      <g transform="rotate(-45 32 32)">
        <rect x="10" y="21" width="44" height="22" rx="11" fill="white" />
        <path d="M32 21h11a11 11 0 0 1 0 22H32z" fill="#2fd3a7" />
      </g>
      <path d="M49 6v12M43 12h12" stroke="#2fd3a7" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark className="size-9 shrink-0" />
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="text-xl font-extrabold tracking-tight text-white">
            Medi<span className="text-[#2fd3a7]">Stock</span>
          </div>
          <div className="truncate text-[10px] font-medium text-white/70">
            Pharmacy Management System
          </div>
        </div>
      )}
    </div>
  );
}
