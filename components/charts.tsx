import Link from "next/link";

/** Palet kategorikal tervalidasi (urutan tetap, tidak diputar). Teks tetap memakai warna teks, bukan warna seri. */
export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600"];

// ---------- Donut ----------

export function Donut({
  data,
  centerLabel,
  centerValue,
  format = (v: number) => String(v),
}: {
  data: { label: string; value: number; color: string }[];
  centerLabel: string;
  centerValue: string;
  format?: (v: number) => string;
}) {
  const total = data.reduce((a, d) => a + d.value, 0);
  const R = 70, r = 48, C = 90;
  let acc = 0;
  const arcs = total
    ? data.filter((d) => d.value > 0).map((d) => {
        const a0 = (acc / total) * Math.PI * 2;
        acc += d.value;
        const a1 = (acc / total) * Math.PI * 2;
        const large = a1 - a0 > Math.PI ? 1 : 0;
        const p = (rad: number, a: number) => [C + rad * Math.sin(a), C - rad * Math.cos(a)];
        // Lingkaran penuh tidak bisa digambar dengan satu busur; pecah dua.
        const full = a1 - a0 >= Math.PI * 2 - 1e-6;
        const path = full
          ? `M${C},${C - R} A${R},${R} 0 1 1 ${C - 0.01},${C - R} L${C - 0.01},${C - r} A${r},${r} 0 1 0 ${C},${C - r} Z`
          : `M${p(R, a0)} A${R},${R} 0 ${large} 1 ${p(R, a1)} L${p(r, a1)} A${r},${r} 0 ${large} 0 ${p(r, a0)} Z`;
        return { ...d, path };
      })
    : [];

  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 180 180" className="size-[168px] shrink-0" role="img" aria-label={`${centerLabel}: ${centerValue}`}>
        <circle cx={C} cy={C} r={(R + r) / 2} fill="none" stroke="var(--color-divider)" strokeWidth={R - r} />
        {arcs.map((a) => (
          <path key={a.label} d={a.path} fill={a.color} stroke="var(--color-panel)" strokeWidth={2} strokeLinejoin="round">
            <title>{`${a.label}: ${format(a.value)} (${Math.round((a.value / total) * 100)}%)`}</title>
          </path>
        ))}
        <text x={C} y={C - 2} textAnchor="middle" className="fill-ink text-[22px] font-semibold">{centerValue}</text>
        <text x={C} y={C + 18} textAnchor="middle" className="fill-muted text-[11px]">{centerLabel}</text>
      </svg>
      <ul className="min-w-[180px] flex-1 space-y-2.5 text-[13px]">
        {data.map((d) => (
          <li key={d.label} className="flex items-center gap-2.5">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: d.color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate">{d.label}</span>
            <span className="font-medium tabular-nums">{format(d.value)}</span>
            <span className="w-10 text-right text-muted tabular-nums">{total ? Math.round((d.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- Area (satu seri, sumbu tunggal) ----------

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v) ?? 10 * p;
}

export function AreaChart({
  points,
  format,
  axisFormat,
  color = "#3e7c66",
  height = 220,
}: {
  points: { label: string; tick?: string; value: number }[];
  format: (v: number) => string;
  axisFormat: (v: number) => string;
  color?: string;
  height?: number;
}) {
  const W = 640, H = height, L = 52, Rr = 12, T = 12, B = 28;
  const max = niceMax(Math.max(...points.map((p) => p.value), 0));
  const x = (i: number) => L + (i * (W - L - Rr)) / Math.max(1, points.length - 1);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const ticks = [0, max / 2, max];
  const step = (W - L - Rr) / Math.max(1, points.length - 1);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Grafik penjualan harian">
      <defs>
        <linearGradient id="area-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.22" />
          <stop offset="1" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={L} x2={W - Rr} y1={y(t)} y2={y(t)} stroke="var(--color-divider)" strokeDasharray={t ? "3 4" : undefined} />
          <text x={L - 8} y={y(t) + 4} textAnchor="end" className="fill-muted text-[11px]">{axisFormat(t)}</text>
        </g>
      ))}
      {points.map((p, i) =>
        p.tick ? (
          <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} className="fill-muted text-[11px]">{p.tick}</text>
        ) : null,
      )}
      <path d={area} fill="url(#area-fill)" />
      <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => (
        <g key={i} className="group">
          {/* Area hover lebih lebar dari titiknya. */}
          <rect x={x(i) - step / 2} y={T} width={step} height={H - T - B} fill="transparent">
            <title>{`${p.label}: ${format(p.value)}`}</title>
          </rect>
          <line x1={x(i)} x2={x(i)} y1={T} y2={y(0)} stroke="var(--color-line-strong)" className="pointer-events-none opacity-0 group-hover:opacity-100" />
          <circle cx={x(i)} cy={y(p.value)} r={4} fill={color} stroke="var(--color-panel)" strokeWidth={2} className="pointer-events-none opacity-0 group-hover:opacity-100" />
        </g>
      ))}
    </svg>
  );
}

// ---------- Gauge setengah lingkaran ----------

export function Gauge({ value, label, sub }: { value: number; label: string; sub?: string }) {
  const v = Math.max(0, Math.min(1.2, value / 100));
  const R = 80, C = 100, Y = 100;
  const end = Math.PI * Math.min(1, v);
  const px = C - R * Math.cos(end), py = Y - R * Math.sin(end);
  const color = value > 100 ? "var(--color-bad)" : value > 80 ? "var(--color-orange)" : "#3e7c66";
  return (
    <div className="text-center">
      <svg viewBox="0 0 200 112" className="mx-auto h-auto w-full max-w-[240px]" role="img" aria-label={`${label}: ${Math.round(value)}%`}>
        <path d={`M${C - R},${Y} A${R},${R} 0 0 1 ${C + R},${Y}`} fill="none" stroke="var(--color-divider)" strokeWidth={16} strokeLinecap="round" />
        {v > 0 && <path d={`M${C - R},${Y} A${R},${R} 0 0 1 ${px.toFixed(1)},${py.toFixed(1)}`} fill="none" stroke={color} strokeWidth={16} strokeLinecap="round" />}
        <text x={C} y={Y - 14} textAnchor="middle" className="fill-ink text-[30px] font-semibold">{Math.round(value)}%</text>
      </svg>
      <div className="-mt-1 text-[13px] font-medium">{label}</div>
      {sub && <div className="text-[12px] text-muted">{sub}</div>}
    </div>
  );
}

// ---------- Pipeline bertahap (chevron) ----------

export function Pipeline({
  stages,
}: {
  stages: { key: string; label: string; count: number; value: string; href: string; items: { label: string; sub: string; href: string }[] }[];
}) {
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[620px] gap-2" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}>
        {stages.map((s, i) => (
          <div key={s.key} className="min-w-0">
            <Link
              href={s.href}
              className="block px-4 py-2.5 text-white hover:brightness-110"
              style={{
                background: ["#123a28", "#1e5a40", "#2f7a58", "#3e8f69", "#5aa57d"][i % 5],
                clipPath: i === stages.length - 1 ? "polygon(0 0, 100% 0, 100% 100%, 0 100%, 10px 50%)" : i === 0 ? "polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%)" : "polygon(0 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%, 10px 50%)",
                borderRadius: i === 0 ? "10px 0 0 10px" : i === stages.length - 1 ? "0 10px 10px 0" : 0,
              }}
            >
              <div className="text-[13px] font-semibold">{s.label}</div>
              <div className="text-[12px] text-white/75">{s.count} order</div>
            </Link>
            <div className="mt-2 px-1 text-[14px] font-semibold tabular-nums">{s.value}</div>
            <ul className="mt-2 space-y-2 px-1">
              {s.items.map((it) => (
                <li key={it.href + it.label}>
                  <Link href={it.href} className="block rounded-[8px] hover:bg-paper">
                    <div className="truncate text-[12.5px] font-medium">{it.label}</div>
                    <div className="truncate text-[11.5px] text-muted">{it.sub}</div>
                  </Link>
                </li>
              ))}
              {s.count > s.items.length && <li className="text-[12px] text-muted">+{s.count - s.items.length} lainnya</li>}
              {s.count === 0 && <li className="text-[12px] text-faint">Tidak ada</li>}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
