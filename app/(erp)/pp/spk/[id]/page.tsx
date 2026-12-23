import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { one, q } from "@/lib/db";
import { date, datetime, idr, n, pct } from "@/lib/fmt";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, IntTag, PageHeader } from "@/components/ui";
import { confirmOp, qcSPK, releaseSPK } from "../../actions";

export const metadata: Metadata = { title: "Detail SPK" };

export default async function SpkDetail({ params }: PageProps<"/pp/spk/[id]">) {
  const { id } = await params;
  const s = await one<{ id: number; no: string; qty: number; status: string; due_date: string; is_sample: boolean; issued_weight: number; wip_value: number; qc_result: string | null; qc_note: string | null; created_at: string; released_at: string | null; closed_at: string | null; created_by: string; bom_id: number; mcode: string; mname: string; kadar: number | null; version: number; shrink_pct: number; so_id: number | null; so_no: string | null; cname: string | null }>(
    `select s.*, m.code mcode, m.name mname, m.kadar, b.version, b.shrink_pct, so.no so_no, c.name cname
     from spk s join material m on m.id=s.material_id join bom b on b.id=s.bom_id
     left join sales_order so on so.id=s.so_id left join customer c on c.id=so.customer_id where s.id=$1`,
    [Number(id)],
  );
  if (!s) notFound();

  const [req, ops, moves, fg] = await Promise.all([
    q<{ code: string; name: string; base_uom: string; qty: number; carat: number; stock: number }>(
      `select m.code, m.name, m.base_uom, bi.qty, bi.carat,
         coalesce((select sum(case when m.base_uom='gr' then l.weight_gr else l.qty end) from lot l where l.material_id=m.id and l.status='AVAILABLE' and l.location_code='WH-RM'),0)::float8 stock
       from bom_item bi join material m on m.id=bi.component_id where bi.bom_id=$1 order by m.mtype, m.code`, [s.bom_id]),
    q<{ id: number; seq: number; op_name: string; wc_code: string; planned_min: number; weight_in: number | null; weight_out: number | null; stone_gr: number | null; scrap_gr: number | null; susut_gr: number | null; status: string; operator: string | null; done_at: string | null }>(
      "select * from spk_op where spk_id=$1 order by seq", [s.id]),
    q<{ id: number; mtype: string; lot_code: string; mcode: string; qty: number; weight_gr: number; value: number; created_at: string }>(
      `select sm.*, l.code lot_code, m.code mcode from stock_move sm join lot l on l.id=sm.lot_id join material m on m.id=sm.material_id
       where sm.spk_id=$1 order by sm.id`, [s.id]),
    q<{ code: string; weight_gr: number; unit_cost: number; status: string; location_code: string }>(
      "select code, weight_gr, unit_cost, status, location_code from lot where spk_id=$1 and code like 'SN-%' order by code", [s.id]),
  ]);

  const shrink = Number(s.shrink_pct);
  const stoneCarat = req.reduce((a, r) => a + Number(r.carat), 0) * s.qty;
  const need = (r: { base_uom: string; qty: number }) => Number(r.qty) * s.qty * (r.base_uom === "gr" ? 1 + shrink / 100 : 1);
  const prodOps = ops.filter((o) => o.wc_code !== "WC-QC");
  const nextOp = prodOps.find((o) => o.status === "PENDING");
  const lastOut = [...prodOps].reverse().find((o) => o.status === "DONE")?.weight_out;
  const totalSusut = prodOps.reduce((a, o) => a + Number(o.susut_gr ?? 0), 0);
  const totalScrap = prodOps.reduce((a, o) => a + Number(o.scrap_gr ?? 0), 0);
  const issued = Number(s.issued_weight);
  const tolPerOp = shrink / Math.max(1, ops.length - 1);

  return (
    <>
      <PageHeader
        module="PP · Shop Floor Control"
        tcode="CO03 / CO11N"
        title={`${s.no} · ${s.mcode}`}
        desc={<>{s.mname} · {s.qty} pcs · BOM v{s.version} · target {date(s.due_date)}{s.so_no && <> · pesanan <span className="code">{s.so_no}</span> ({s.cname}) <IntTag code="INT-03" /></>}</>}
      >
        {s.is_sample && <Badge tone="gold">SPK sampel</Badge>}
        <Badge s={s.status} />
        <Link href="/pp/spk" className="btn">Daftar SPK</Link>
      </PageHeader>

      <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["Logam dikeluarkan", issued ? n(issued, "g") : "–"],
          ["Berat terakhir", lastOut != null ? n(lastOut, "g") : "–"],
          ["Scrap dikembalikan", totalScrap ? n(totalScrap.toFixed(3), "g") : "–"],
          ["Susut", issued ? `${n(totalSusut.toFixed(3), "g")} · ${pct((totalSusut / issued) * 100, 2)}` : "–"],
          ["Toleransi BOM", pct(shrink)],
        ].map(([k, v]) => (
          <div key={k} className="card px-4 py-3">
            <div className="text-[12px] text-muted">{k}</div>
            <div className="mt-1 text-[18px] font-medium tabular-nums">{v}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          {s.status === "PLANNED" ? (
            <Card title="Kebutuhan material & release" flush>
              <table className="tbl">
                <thead><tr><th>Komponen</th><th className="r">Kebutuhan</th><th className="r">Stok gudang RM</th><th /></tr></thead>
                <tbody>
                  {req.map((r) => {
                    const ok = Number(r.stock) >= need(r) - 1e-9;
                    return (
                      <tr key={r.code}>
                        <td><div className="code">{r.code}</div><div className="text-[12px] text-muted">{r.name}</div></td>
                        <td className="r">{n(need(r).toFixed(3), r.base_uom)}</td>
                        <td className="r">{n(r.stock, r.base_uom)}</td>
                        <td>{ok ? <Badge tone="ok">cukup</Badge> : <Badge tone="bad">kurang</Badge>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="border-t border-line p-4">
                <ActionForm action={releaseSPK} submit="Release SPK & issue material">
                  <input type="hidden" name="id" value={s.id} />
                  <p className="text-[13px] text-muted">
                    Material diambil FIFO dari gudang RM ke WIP dan nilainya dijurnal ke persediaan dalam proses (<IntTag code="INT-06" />).
                  </p>
                </ActionForm>
              </div>
            </Card>
          ) : (
            <Card title="Operasi & pencatatan berat" flush>
              <table className="tbl">
                <thead>
                  <tr><th>Operasi</th><th className="r">Masuk</th><th className="r">+ Batu</th><th className="r">Keluar</th><th className="r">Scrap</th><th className="r">Susut</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {ops.map((o) => {
                    const base = Number(o.weight_in ?? 0) + Number(o.stone_gr ?? 0);
                    const p = base ? (Number(o.susut_gr) / base) * 100 : 0;
                    return (
                      <tr key={o.id}>
                        <td>
                          <span className="code text-muted">{o.seq}</span> {o.op_name} <span className="code text-muted">{o.wc_code}</span>
                          <div className="text-[12px] text-muted">{n(o.planned_min)} mnt{o.operator && ` · ${o.operator} · ${datetime(o.done_at)}`}</div>
                        </td>
                        <td className="r">{o.weight_in != null ? n(o.weight_in) : "–"}</td>
                        <td className="r">{Number(o.stone_gr) ? n(o.stone_gr) : "–"}</td>
                        <td className="r">{o.weight_out != null ? n(o.weight_out) : "–"}</td>
                        <td className="r">{o.scrap_gr != null ? n(o.scrap_gr) : "–"}</td>
                        <td className={`r ${p > tolPerOp ? "font-semibold text-bad" : ""}`}>
                          {o.susut_gr != null ? <>{n(o.susut_gr)} <span className="text-[11px] text-muted">({p.toFixed(2)}%)</span></> : "–"}
                        </td>
                        <td>{o.status === "DONE" ? <Badge tone="ok">Selesai</Badge> : <Badge tone="neutral">Menunggu</Badge>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {nextOp && ["RELEASED", "IN_PROGRESS"].includes(s.status) && (
                <div className="border-t border-line bg-paper/40 p-4">
                  <div className="mb-3 text-[13px] font-semibold">Konfirmasi operasi {nextOp.seq} · {nextOp.op_name}</div>
                  <ActionForm action={confirmOp} submit="Konfirmasi operasi">
                    <input type="hidden" name="op_id" value={nextOp.id} />
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                      <Field label="Berat masuk (g)">
                        <input name="weight_in" className="inp" defaultValue={lastOut ?? issued} inputMode="decimal" required />
                      </Field>
                      <Field label="Berat batu dipasang (g)" hint={nextOp.wc_code === "WC-BTU" ? `BOM: ${n(stoneCarat)} ct × 0,2` : undefined}>
                        <input name="stone_gr" className="inp" defaultValue={nextOp.wc_code === "WC-BTU" ? Math.round(stoneCarat * 0.2 * 1000) / 1000 : 0} inputMode="decimal" />
                      </Field>
                      <Field label="Berat keluar (g)">
                        <input name="weight_out" className="inp" inputMode="decimal" required />
                      </Field>
                      <Field label="Scrap / serbuk (g)">
                        <input name="scrap_gr" className="inp" defaultValue="0" inputMode="decimal" />
                      </Field>
                    </div>
                    <p className="text-[12px] text-muted">Susut = berat masuk + berat batu dipasang − berat keluar − scrap. Peringatan muncul bila melebihi {tolPerOp.toFixed(2)}% per operasi.</p>
                  </ActionForm>
                </div>
              )}

              {s.status === "QC" && (
                <div className="border-t border-line bg-paper/40 p-4">
                  <div className="mb-3 text-[13px] font-semibold">Quality control hasil produksi</div>
                  <ActionForm action={qcSPK} submit="Simpan hasil QC">
                    <input type="hidden" name="id" value={s.id} />
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Keputusan">
                        <select name="result" className="inp">
                          <option value="PASS">Lulus: terima FG berserial & tutup SPK</option>
                          <option value="REWORK">Rework: ulangi operasi terakhir</option>
                          <option value="REJECT">Tolak: tidak bisa di-rework, lebur jadi scrap</option>
                        </select>
                      </Field>
                      <Field label="Catatan QC"><input name="note" className="inp" placeholder="Kadar, dimensi, finishing" /></Field>
                    </div>
                    <p className="text-[12px] text-muted">
                      Lulus: FG masuk gudang FG dengan serial SN-, scrap kembali ke stok. Tolak: seluruh logam dilebur menjadi lot scrap SC-SCR-AU750 dan kerugiannya dijurnal ke selisih persediaan. Biaya SPK dikirim ke FI (<IntTag code="INT-08" />), status pesanan ke SD (<IntTag code="INT-03" />).
                    </p>
                  </ActionForm>
                </div>
              )}
            </Card>
          )}

          {fg.length > 0 && (
            <Card title="Barang jadi berserial" flush>
              <table className="tbl">
                <thead><tr><th>Serial</th><th className="r">Berat</th><th className="r">Harga pokok</th><th>Lokasi</th><th>Status</th></tr></thead>
                <tbody>
                  {fg.map((f) => (
                    <tr key={f.code}>
                      <td><Link href={`/sd/telusur?sn=${f.code}`} className="code link">{f.code}</Link></td>
                      <td className="r">{n(f.weight_gr, "g")}</td>
                      <td className="r">{idr(f.unit_cost)}</td>
                      <td className="code">{f.location_code}</td>
                      <td><Badge s={f.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card title="Riwayat SPK">
            <dl className="grid grid-cols-[120px_1fr] gap-y-1.5 text-[13px]">
              <dt className="text-muted">Dibuat</dt><dd>{s.created_by} · {datetime(s.created_at)}</dd>
              <dt className="text-muted">Dirilis</dt><dd>{datetime(s.released_at)}</dd>
              <dt className="text-muted">Ditutup</dt><dd>{datetime(s.closed_at)}</dd>
              <dt className="text-muted">Hasil QC</dt><dd>{s.qc_result ?? "–"}{s.qc_note && ` · ${s.qc_note}`}</dd>
              <dt className="text-muted">Nilai WIP</dt><dd>{idr(s.wip_value)}</dd>
            </dl>
          </Card>
          <Card title="Pergerakan stok terkait SPK" flush>
            {moves.length === 0 ? (
              <p className="p-4 text-[13px] text-muted">Belum ada pergerakan material.</p>
            ) : (
              <table className="tbl">
                <tbody>
                  {moves.map((m) => (
                    <tr key={m.id}>
                      <td><Badge tone={m.mtype === "GI_SPK" ? "info" : m.mtype === "FG_RECEIPT" ? "ok" : "gold"}>{m.mtype}</Badge></td>
                      <td><div className="code">{m.lot_code}</div><div className="code text-[11px] text-muted">{m.mcode}</div></td>
                      <td className="r">{Number(m.weight_gr) ? n(m.weight_gr, "g") : n(m.qty, "pcs")}</td>
                      <td className="r">{idr(m.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
