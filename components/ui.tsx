import Link from "next/link";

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
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
      <div className="min-w-0">
        <div className="mb-1 flex items-center gap-2 text-[11.5px] text-muted">
          {module && <span className="font-semibold tracking-wider uppercase">{module}</span>}
          {tcode && <span className="rounded border border-line px-1.5 py-px font-mono text-[10.5px]">{tcode}</span>}
        </div>
        <h1 className="text-[20px] font-semibold tracking-tight">{title}</h1>
        {desc && <p className="mt-1 max-w-3xl text-[13px] text-muted">{desc}</p>}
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
          {aside && <div className="text-[12px] text-muted">{aside}</div>}
        </header>
      )}
      <div className={flush ? "overflow-x-auto" : "card-b"}>{children}</div>
    </section>
  );
}

const TONE: Record<string, string> = {
  ok: "bg-ok-soft text-ok border-ok/20",
  warn: "bg-warn-soft text-warn border-warn/25",
  bad: "bg-bad-soft text-bad border-bad/20",
  info: "bg-info-soft text-info border-info/20",
  gold: "bg-gold-soft text-gold border-gold/25",
  neutral: "bg-paper text-muted border-line",
};

const STATUS_TONE: Record<string, keyof typeof TONE> = {
  OPEN: "info", PENDING: "warn", APPROVED: "ok", REJECTED: "bad", PO: "neutral", PR: "neutral",
  PARTIAL: "warn", COMPLETE: "ok", CANCELLED: "neutral", COVERED: "ok",
  AVAILABLE: "ok", RESERVED: "warn", SOLD: "neutral", CONSUMED: "neutral", QC_HOLD: "warn",
  PLANNED: "neutral", RELEASED: "info", IN_PROGRESS: "info", QC: "warn", DONE: "ok", CLOSED: "neutral",
  DRAFT: "neutral", CONFIRMED: "info", DELIVERED: "warn", INVOICED: "warn", PAID: "ok",
  REQUESTED: "warn", POSTED: "ok", PASS: "ok", FAIL: "bad",
  SAMPLE: "gold", ACTIVE: "ok", OBSOLETE: "neutral", LATE: "bad",
};

const STATUS_LABEL: Record<string, string> = {
  OPEN: "Open", PENDING: "Menunggu approval", APPROVED: "Disetujui", REJECTED: "Ditolak", PO: "Sudah PO", PR: "Sudah PR",
  PARTIAL: "Partial", COMPLETE: "Complete", CANCELLED: "Batal", COVERED: "Tertutup stok",
  AVAILABLE: "Tersedia", RESERVED: "Direservasi", SOLD: "Terjual", CONSUMED: "Terpakai", QC_HOLD: "Tahan QC",
  PLANNED: "Planned", RELEASED: "Released", IN_PROGRESS: "Dikerjakan", QC: "Menunggu QC", DONE: "Selesai QC", CLOSED: "Closed",
  DRAFT: "Draft", CONFIRMED: "Dikonfirmasi", DELIVERED: "Dikirim", INVOICED: "Difakturkan", PAID: "Lunas",
  REQUESTED: "Diminta", POSTED: "Diposting", PASS: "Lulus", FAIL: "Gagal",
  SAMPLE: "Sampel", ACTIVE: "Aktif", OBSOLETE: "Usang", LATE: "Terlambat",
};

export function Badge({ s, tone, children }: { s?: string; tone?: keyof typeof TONE; children?: React.ReactNode }) {
  const t = tone ?? (s ? STATUS_TONE[s] : undefined) ?? "neutral";
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-px text-[11.5px] font-medium whitespace-nowrap ${TONE[t]}`}>
      {children ?? (s ? STATUS_LABEL[s] ?? s : "")}
    </span>
  );
}

export function Stat({
  label,
  value,
  sub,
  href,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  href?: string;
  tone?: "bad" | "warn";
}) {
  const body = (
    <div className="card h-full px-4 py-3 transition-colors hover:border-line-strong">
      <div className="text-[12px] text-muted">{label}</div>
      <div className={`mt-1 text-[22px] font-semibold tabular-nums tracking-tight ${tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : ""}`}>
        {value}
      </div>
      {sub && <div className="mt-0.5 text-[12px] text-muted">{sub}</div>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function Field({ label, children, hint, className = "" }: { label: string; children: React.ReactNode; hint?: string; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="lbl">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11.5px] text-faint">{hint}</span>}
    </label>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-4 py-8 text-center text-[13px] text-muted">{children}</div>;
}

export function IntTag({ code }: { code: string }) {
  return (
    <Link href={`/integrasi?code=${code}`} className="rounded bg-gold-soft px-1 py-px font-mono text-[10.5px] font-medium text-gold hover:underline">
      {code}
    </Link>
  );
}

export function Skeleton() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="h-6 w-56 rounded bg-line" />
      <div className="h-4 w-96 rounded bg-line/70" />
      <div className="h-64 rounded-md border border-line bg-panel" />
    </div>
  );
}
