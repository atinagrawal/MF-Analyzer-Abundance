#!/usr/bin/env python3
"""
pms_inflows_analyze.py — PMS net-inflow concentration analysis from APMI VISTA data

Input:  the APMI VISTA dashboard payload (the same JSON that scripts/sync_apmi_vista.mjs
        downloads from APMI's public dashboard API), saved to a file.
Output: metrics.json for render_infographic.py, plus a per-manager CSV to check numbers.

Usage:
    python3 pms_inflows_analyze.py dashboard.json --list-fields
    python3 pms_inflows_analyze.py dashboard.json --start 2025-11 --end 2026-11 \
        --drawdown-month 2026-03 --out metrics.json --csv managers.csv

Method (printed into the graphic's footer):
  * Core AUM = grandTotalAum minus PF/EPFO mandates. Universe = managers present in both
    months with core AUM >= MIN_AUM at both ends, >= MIN_CLIENTS clients at the end, average
    ticket <= MAX_TICKET Cr, PF share <= 50% and advisory share <= 50% of AUM.
  * Net inflow = sum over the months after START up to END of the monthly net flows
    (discretionary + non-discretionary + co-investment, whichever the payload carries).
  * Inflow % = net inflow / core AUM in START month.
  * 12M return and 1M return are as reported to SEBI. A blank, "-" or exactly 0 is treated
    as "not reported" (the payload uses 0 for managers that report nothing).
"""
import argparse
import csv
import json
import re
import statistics
import sys

MIN_AUM = 100.0      # Rs Cr, both ends
MIN_CLIENTS = 50
MAX_TICKET = 25.0    # Rs Cr per client
TOP_N = 9            # managers shown in the table (override with --top)

NAME_OVERRIDES = {
    # registrationNo: display name. Keeps names short and avoids the word "advisor".
    "INP000005000": "Buoyant Capital",
    "INP000007377": "Dezerv",
    "INP000006387": "Carnelian",
    "INP000006129": "Stallion Asset",
    "INP000007641": "Neo",
    "INP000003419": "Alfaccurate",
    "INP000008640": "360 ONE Alternates",
    "INP000005829": "Green Lantern Capital",
    "INP000005777": "Equitree Capital",
    "INP000008950": "Finwizard",
    "INP000009117": "Angel One AM",
    "INP000008914": "Qode",
    "INP000008701": "V.E.C Assago",
    "INP000007818": "Waterfield",
    "INP000008516": "Xponent Tribe",
}
STRIP = r"\b(private|pvt|limited|ltd|llp|co|company|management|managers|manager|asset|assets|" \
        r"advisors|advisers|advisory|capital management|investment|investments|services|india|&|and)\b\.?"


def num(v):
    try:
        if v in (None, "", "-"):
            return None
        return float(v)
    except (TypeError, ValueError):
        return None


def n0(v):
    x = num(v)
    return 0.0 if x is None else x


def short_name(p):
    reg = (p.get("registrationNo") or "").strip()
    if reg in NAME_OVERRIDES:
        return NAME_OVERRIDES[reg]
    s = re.sub(STRIP, " ", (p.get("name") or "").lower())
    s = re.sub(r"[^\w.& ]", " ", s)
    s = " ".join(w for w in s.split() if w)
    return s.title()[:24] or reg


def detect_flow_keys(sample_keys):
    """Return the per-month net-flow keys present in the payload."""
    keys = list(sample_keys)
    low = {k: k.lower() for k in keys}

    def find(pred):
        return [k for k in keys if pred(low[k])]

    net_month = find(lambda k: "net" in k and "month" in k and "fy" not in k)
    disc = [k for k in net_month if low[k].startswith("disc")]
    nd = [k for k in net_month if low[k].startswith("nd") or "nondisc" in low[k]]
    coinv = [k for k in net_month if "coinv" in low[k]]
    return {"disc": disc, "nd": nd, "coinv": coinv}


def core(p):
    grand = n0(p.get("grandTotalAum"))
    pf = n0(p.get("discPfEpfoAum")) + n0(p.get("ndPfEpfoAum")) + n0(p.get("advisoryPfEpfoAum"))
    cl = n0(p.get("clientsTotal"))
    pfc = n0(p.get("discPfEpfoClients")) + n0(p.get("ndPfEpfoClients")) + n0(p.get("advisoryPfEpfoClients"))
    pms = n0(p.get("aumDiscretionaryTotal")) + n0(p.get("aumNonDiscretionaryTotal")) + n0(p.get("coInvTotal"))
    return {"grand": grand, "pf": pf, "aum": max(0.0, grand - pf), "clients": max(0.0, cl - pfc), "pms": pms}


def reported(v):
    x = num(v)
    return None if x is None or x == 0 else x


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("payload")
    ap.add_argument("--start")
    ap.add_argument("--end")
    ap.add_argument("--drawdown-month")
    ap.add_argument("--top", type=int, default=TOP_N)
    ap.add_argument("--list-fields", action="store_true")
    ap.add_argument("--out", default="metrics.json")
    ap.add_argument("--csv", default=None)
    a = ap.parse_args()

    data = json.load(open(a.payload))
    months = {m["id"]: m for m in data.get("months", [])}
    ids = sorted(months)
    if not ids:
        sys.exit("No months in payload")
    first = months[ids[-1]]["report"]["providerDetails"][0]

    if a.list_fields:
        print("Months:", ids[0], "→", ids[-1], f"({len(ids)})")
        for k in sorted(first):
            print(f"  {k}: {first[k]!r}"[:110])
        print("Detected net-flow keys:", detect_flow_keys(first.keys()))
        return

    start, end = a.start or ids[-13], a.end or ids[-1]
    assert start in months and end in months, f"months available: {ids}"
    span = [m for m in ids if start < m <= end]
    flow_keys = detect_flow_keys(first.keys())
    used_keys = flow_keys["disc"] + flow_keys["nd"] + flow_keys["coinv"]
    if not flow_keys["nd"]:
        print("WARNING: no non-discretionary net-flow field found; inflows cover discretionary"
              + (" + co-investment" if flow_keys["coinv"] else "") + " only.", file=sys.stderr)

    # Sanity check for the month mix-up seen in MFCalc's copy: two months with identical data.
    sig = {}
    for mid in ids:
        pd_ = months[mid]["report"]["providerDetails"]
        s = round(sum(n0(p.get("grandTotalAum")) for p in pd_), 2)
        if s in sig:
            print(f"WARNING: {mid} has the same total AUM as {sig[s]}; check the payload's months.", file=sys.stderr)
        sig[s] = mid

    def by_reg(mid):
        return {(p.get("registrationNo") or "").strip(): p for p in months[mid]["report"]["providerDetails"]}

    if not a.drawdown_month:
        # pick the month in the window with the lowest median reported 1-month return
        worst = None
        for mid in span:
            rs = [reported(p.get("return1Month")) for p in months[mid]["report"]["providerDetails"]]
            rs = [x for x in rs if x is not None]
            if len(rs) >= 20:
                med = statistics.median(rs)
                if worst is None or med < worst[1]:
                    worst = (mid, med)
        if worst and worst[1] < 0:
            a.drawdown_month = worst[0]

    S, E = by_reg(start), by_reg(end)
    per_month = {mid: by_reg(mid) for mid in span}

    rows = []
    excluded = []
    for reg, ps in S.items():
        pe = E.get(reg)
        if not reg or pe is None:
            continue
        c0, c1 = core(ps), core(pe)
        adv = n0(pe.get("advisoryAum"))
        ok = (c0["aum"] >= MIN_AUM and c1["aum"] >= MIN_AUM and c1["clients"] >= MIN_CLIENTS
              and c1["aum"] / c1["clients"] <= MAX_TICKET
              and c1["pf"] <= 0.5 * c1["grand"] and adv <= 0.5 * c1["grand"])
        if not ok:
            if max(c0["aum"], c1["aum"]) >= MIN_AUM:
                why = []
                if c0["aum"] < MIN_AUM or c1["aum"] < MIN_AUM: why.append("aum<min")
                if c1["clients"] < MIN_CLIENTS: why.append("clients<min")
                if c1["clients"] and c1["aum"] / c1["clients"] > MAX_TICKET: why.append("ticket>max")
                if c1["pf"] > 0.5 * c1["grand"]: why.append("pf-heavy")
                if adv > 0.5 * c1["grand"]: why.append("advisory-led")
                excluded.append((reg, pe.get("name"), round(c0["aum"]), round(c1["aum"]), int(c0["clients"]), int(c1["clients"]), ";".join(why)))
            continue
        monthly = []
        for mid in span:
            p = per_month[mid].get(reg)
            monthly.append(sum(n0(p.get(k)) for k in used_keys) if p else 0.0)
        inflow = sum(monthly)
        rows.append({
            "reg": reg, "name": short_name(pe), "full_name": pe.get("name"),
            "aum0": c0["aum"], "aum1": c1["aum"], "cl0": c0["clients"], "cl1": c1["clients"],
            "inflow": inflow, "inflow_pct": 100 * inflow / c0["aum"],
            "aum_growth": 100 * (c1["aum"] / c0["aum"] - 1),
            "client_growth": 100 * (c1["clients"] / c0["clients"] - 1),
            "ticket": c1["aum"] / c1["clients"],
            "r1y": reported(pe.get("return1Year")),
            "r1m_dd": reported(by_reg(a.drawdown_month).get(reg, {}).get("return1Month")) if a.drawdown_month else None,
            "monthly": monthly,
        })

    rows.sort(key=lambda r: r["inflow"], reverse=True)
    total = sum(r["inflow"] for r in rows)
    top_n = min(a.top, len(rows))
    top, rest = rows[:top_n], rows[top_n:]
    top_in = sum(r["inflow"] for r in top)
    rest_in = total - top_in
    rest_aum0 = sum(r["aum0"] for r in rest)

    # returns terciles
    rep = sorted([r for r in rows if r["r1y"] is not None], key=lambda r: r["r1y"])
    k = len(rep) // 3
    terc = {"reporters": len(rep),
            "best": statistics.median([r["inflow_pct"] for r in rep[-k:]]) if k else None,
            "worst": statistics.median([r["inflow_pct"] for r in rep[:k]]) if k else None}

    # soft months: months where everyone outside the 20 fastest growers saw net outflows
    fastest = sorted(rows, key=lambda r: r["inflow_pct"], reverse=True)[:20]
    fset = {r["reg"] for r in fastest}
    soft = []
    for j, mid in enumerate(span):
        f_in = sum(r["monthly"][j] for r in rows if r["reg"] in fset)
        o_in = sum(r["monthly"][j] for r in rows if r["reg"] not in fset)
        if o_in < 0:
            soft.append((mid, f_in, o_in))

    dd = None
    if a.drawdown_month:
        reps = [r["r1m_dd"] for r in rows if r["r1m_dd"] is not None]
        dd = {"month": months[a.drawdown_month].get("label", a.drawdown_month),
              "typical": round(statistics.median(reps), 1) if reps else None,
              "items": [{"name": r["name"].split()[0], "r": round(r["r1m_dd"], 1)}
                        for r in top if r["r1m_dd"] is not None][:3],
              "note": "One-month return as reported to SEBI"}

    def lab(mid):
        return months[mid].get("label", mid)

    out = {
        "draft": False,
        "window": {"start": lab(start), "end": lab(end)},
        "universe_count": len(rows),
        "top_n": top_n,
        "top_share_pct": round(100 * top_in / total) if total else None,
        "top_inflow_cr": round(top_in), "rest_inflow_cr": round(rest_in),
        "rest_aum_add_pct": round(100 * rest_in / rest_aum0, 1) if rest_aum0 else None,
        "top": [{"name": r["name"], "aum0": round(r["aum0"]), "aum1": round(r["aum1"]), "inflow": round(r["inflow"]),
                 "inflow_pct": round(r["inflow_pct"]), "client_growth": round(r["client_growth"])} for r in top],
        "small_base": [{"name": r["name"], "aum0": round(r["aum0"]), "aum1": round(r["aum1"]), "growth": round(r["aum_growth"])}
                       for r in sorted([r for r in rows if r["aum0"] <= 650], key=lambda r: r["aum_growth"], reverse=True)[:6]],
        "drawdown": dd,
        "terciles": terc,
        "clients": {"top": round(sum(r["cl1"] - r["cl0"] for r in top)), "rest": round(sum(r["cl1"] - r["cl0"] for r in rest))},
        "soft_months": {"count": len(soft), "fastest20_inflow": round(sum(s[1] for s in soft)),
                        "rest_outflow": round(sum(s[2] for s in soft))},
        "monthly": [{"month": mid, "top": round(sum(r["monthly"][j] for r in top)),
                     "rest": round(sum(r["monthly"][j] for r in rest))} for j, mid in enumerate(span)],
        "concentration_curve": [round(100 * sum(r["inflow"] for r in rows[:i + 1]) / total, 2) for i in range(len(rows))] if total else [],
        "flow_fields_used": used_keys,
    }
    json.dump(out, open(a.out, "w"), indent=2, ensure_ascii=False)
    print(f"wrote {a.out}: {len(rows)} managers, top {top_n} = {out['top_share_pct']}% of ₹{round(total):,} Cr")

    if a.csv:
        with open(a.csv.replace(".csv", "_excluded.csv"), "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["registration_no", "name", "aum_start", "aum_end", "clients_start", "clients_end", "reason"])
            w.writerows(excluded)
        with open(a.csv, "w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["rank", "registration_no", "name", "aum_start", "aum_end", "net_inflow", "inflow_pct",
                        "clients_start", "clients_end", "ticket_cr", "return_1y_reported"])
            for i, r in enumerate(rows, 1):
                w.writerow([i, r["reg"], r["full_name"], round(r["aum0"], 2), round(r["aum1"], 2), round(r["inflow"], 2),
                            round(r["inflow_pct"], 1), int(r["cl0"]), int(r["cl1"]), round(r["ticket"], 2), r["r1y"]])


if __name__ == "__main__":
    main()
