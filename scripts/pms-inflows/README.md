# PMS net-inflows graphic

Builds a 1080x1350 branded infographic of PMS net inflows from APMI VISTA (SEBI monthly PMS compliance data).

- `pms_inflows_analyze.py dashboard.json --start YYYY-MM --end YYYY-MM [--drawdown-month YYYY-MM] --out metrics.json --csv managers.csv`
- `render_infographic.py metrics.json out.png [--svg out.svg]` (needs `pip install cairosvg pillow` and the Inter font)
- `.github/workflows/pms-inflows-graphic.yml` runs both on the 16th of each month (or by hand) and uploads the PNG, metrics and CSV as an artifact. It writes nothing to the database, R2 or the repo.

Method: core AUM = grand total AUM minus PF/EPFO mandates. Universe = managers with core AUM >= Rs 100 Cr at both ends,
50+ clients, ticket <= Rs 25 Cr, PF share <= 50%, and PMS (disc + non-disc + co-investment) >= 50% of AUM.
Net inflow = sum of monthly net flows found in the payload (run with `--list-fields` to see which). Returns are as
reported to SEBI; 0 or blank is treated as not reported. Check `managers.csv` before posting anything.
