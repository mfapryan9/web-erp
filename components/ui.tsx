import Link from "next/link";
import type { LucideIcon } from "lucide-react";

export function PageHeader({
  title,
  tcode,
  module,
  desc,
  children,
}: {
  title: string;
  tcode?: string;
  module?: string;
  desc?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="mb-1 flex items-center gap-2 text-[12px] text-muted">
          {module && <span className="font-medium tracking-[0.08em] uppercase">{module}</span>}
          {tcode && <span className="rounded-full border border-line px-2 font-mono text-[11px] leading-[18px]">{tcode}</span>}
        </div>
        <h1 className="text-[22px] leading-8 font-semibold tracking-[-0.01em]">{title}</h1>
        {desc && <p className="mt-1 max-w-3xl text-[13px] leading-[18px] text-muted">{desc}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Card({
  title,
  aside,
  children,
  className = "",
  flush,
}: {
  title?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  flush?: boolean;
}) {
  return (
    <section className={`card ${className}`}>
      {title && (
        <header className="card-h">
          <h2 className="card-t">{title}</h2>
          {aside && <div className="text-[13px] text-muted">{aside}</div>}
        </header>
      )}
      <div className={flush ? "overflow-x-auto" : "card-b"}>{children}</div>
    </section>
  );
}

const TONE: Record<string, string> = {
  ok: "bg-ok-soft text-ok",
  // Teks kuning #E0A100 tidak lolos kontras; referensi menulis "Pending" dengan teks primer.
  warn: "bg-warn-soft text-ink",
  bad: "bg-bad-soft text-bad",
  info: "bg-info-soft text-info",
  gold: "bg-gold-soft text-gold",
  neutral: "bg-paper text-muted",
};

const STATUS_TONE: Record<string, keyof typeof TONE> = {
  OPEN: "info", PENDING: "warn", APPROVED: "ok", REJECTED: "bad", PO: "neutral", PR: "neutral",
  PARTIAL: "warn", COMPLETE: "ok", CANCELLED: "neutral", COVERED: "ok",
  AVAILABLE: "ok", RESERVED: "warn", SOLD: "neutral", CONSUMED: "neutral", QC_HOLD: "warn",
  PLANNED: "neutral", RELEASED: "info", IN_PROGRESS: "info", QC: "warn", DONE: "ok", CLOSED: "neutral",
  QUOTATION: "gold", DRAFT: "neutral", CONFIRMED: "info", DELIVERED: "warn", INVOICED: "warn", PAID: "ok",
  REQUESTED: "warn", POSTED: "ok", PASS: "ok", FAIL: "bad",
  SAMPLE: "gold", ACTIVE: "ok", OBSOLETE: "neutral", LATE: "bad",
};

const STATUS_LABEL: Record<string, string> = {
  OPEN: "Open", PENDING: "Menunggu approval", APPROVED: "Disetujui", REJECTED: "Ditolak", PO: "Sudah PO", PR: "Sudah PR",
  PARTIAL: "Partial", COMPLETE: "Complete", CANCELLED: "Batal", COVERED: "Tertutup stok",
  AVAILABLE: "Tersedia", RESERVED: "Direservasi", SOLD: "Terjual", CONSUMED: "Terpakai", QC_HOLD: "Tahan QC",
  PLANNED: "Planned", RELEASED: "Released", IN_PROGRESS: "Dikerjakan", QC: "Menunggu QC", DONE: "Selesai QC", CLOSED: "Closed",
  QUOTATION: "Quotation", DRAFT: "Draft", CONFIRMED: "Dikonfirmasi", DELIVERED: "Dikirim", INVOICED: "Difakturkan", PAID: "Lunas",
  REQUESTED: "Diminta", POSTED: "Diposting", PASS: "Lulus", FAIL: "Gagal",
  SAMPLE: "Sampel", ACTIVE: "Aktif", OBSOLETE: "Usang", LATE: "Terlambat",
};

export function Badge({ s, tone, children }: { s?: string; tone?: keyof typeof TONE; children?: React.ReactNode }) {
  const t = tone ?? (s ? STATUS_TONE[s] : undefined) ?? "neutral";
  return (
    <span className={`inline-flex h-[22px] items-center rounded-full px-2.5 text-[12px] font-medium whitespace-nowrap ${TONE[t]}`}>
      {children ?? (s ? STATUS_LABEL[s] ?? s : "")}
    </span>
  );
}

const ICON_TONE = {
  forest: "bg-forest text-lime",
  green: "bg-ok-soft text-ok",
  lime: "bg-lime-soft text-forest",
  orange: "bg-orange/20 text-[#a5591a]",
  red: "bg-bad-soft text-bad",
  blue: "bg-[#e8f0fb] text-[#2563b8]",
} as const;

export function Stat({
  label,
  value,
  sub,
  href,
  tone,
  icon: Icon,
  iconTone = "forest",
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  href?: string;
  tone?: "bad" | "warn";
  icon?: LucideIcon;
  iconTone?: keyof typeof ICON_TONE;
}) {
  const body = (
    <div className={`card flex h-full items-start gap-3.5 p-4 ${href ? "hover:border-line-strong hover:shadow-[var(--shadow-card-hover)]" : ""}`}>
      {Icon && (
        <span className={`grid size-11 shrink-0 place-items-center rounded-full ${ICON_TONE[iconTone]}`} aria-hidden>
          <Icon className="size-5" strokeWidth={1.75} />
        </span>
      )}
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[13px] font-medium text-muted">
          {tone && <span className={`size-2 rounded-full ${tone === "bad" ? "bg-bad" : "bg-warn"}`} aria-hidden />}
          {label}
        </div>
        <div className={`mt-0.5 text-[22px] leading-8 font-semibold tracking-[-0.02em] whitespace-nowrap tabular-nums xl:text-[20px] 2xl:text-[22px] ${tone === "bad" ? "text-bad" : ""}`}>{value}</div>
        {sub && <div className="mt-0.5 text-[12px] text-muted">{sub}</div>}
      </div>
    </div>
  );
  return href ? <Link href={href} className="block rounded-[14px]">{body}</Link> : body;
}

/** Tab filter bersegmen dengan jumlah opsional. */
export function Tabs({ items, className = "" }: { items: { href: string; label: string; on: boolean; count?: number }[]; className?: string }) {
  return (
    <nav className={`tabs ${className}`} aria-label="Filter">
      {items.map((it) => (
        <Link key={it.href} href={it.href} className={`tab ${it.on ? "tab-on" : ""}`} aria-current={it.on ? "page" : undefined}>
          {it.label}
          {it.count !== undefined && <span className="n">{it.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function Field({ label, children, hint, className = "" }: { label: string; children: React.ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="lbl">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[13px] text-muted">{hint}</span>}
    </label>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-5 py-8 text-center text-[13.5px] text-muted">{children}</div>;
}

export function IntTag({ code }: { code: string }) {
  return (
    <Link href={`/integrasi?code=${code}`} className="rounded-full bg-gold-soft px-2 py-0.5 font-mono text-[11px] font-medium text-gold hover:underline">
      {code}
    </Link>
  );
}

export function Skeleton() {
  return (
    <div className="animate-pulse space-y-4" role="status" aria-label="Memuat">
      <div className="h-8 w-56 rounded bg-paper" />
      <div className="h-4 w-96 max-w-full rounded bg-paper" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 rounded-[14px] bg-white" />)}
      </div>
      <div className="h-64 rounded-[14px] bg-white" />
    </div>
  );
}
