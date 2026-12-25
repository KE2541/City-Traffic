import asyncio, httpx
from pathlib import Path
from app.paypal_service import _token, BASE

async def main():
    async with httpx.AsyncClient(timeout=30) as c:
        h = {"Authorization": f"Bearer {await _token(c)}", "Content-Type": "application/json"}
        r = await c.post(f"{BASE}/v1/catalogs/products", headers=h, json={
            "name": "City Traffic Premium", "type": "SERVICE", "category": "SOFTWARE"})
        r.raise_for_status(); product = r.json()["id"]; print("product", product)
        ids = {}
        for plan, amount, unit in [("monthly","1.00","MONTH"),("yearly","12.00","YEAR")]:
            r = await c.post(f"{BASE}/v1/billing/plans", headers=h, json={
                "product_id": product, "name": f"Premium {plan}", "status": "ACTIVE",
                "billing_cycles": [{"frequency": {"interval_unit": unit, "interval_count": 1},
                    "tenure_type": "REGULAR", "sequence": 1, "total_cycles": 0,
                    "pricing_scheme": {"fixed_price": {"value": amount, "currency_code": "USD"}}}],
                "payment_preferences": {"auto_bill_outstanding": True,
                    "setup_fee_failure_action": "CONTINUE", "payment_failure_threshold": 3}})
            r.raise_for_status(); ids[plan] = r.json()["id"]; print(plan, ids[plan])
    p = Path.home()/"City_traffic-app"/".env"; lines = p.read_text().splitlines()
    lines = [f"PAYPAL_PLAN_MONTHLY={ids['monthly']}" if l.startswith("PAYPAL_PLAN_MONTHLY=") else
             f"PAYPAL_PLAN_YEARLY={ids['yearly']}" if l.startswith("PAYPAL_PLAN_YEARLY=") else l for l in lines]
    p.write_text("\n".join(lines)+"\n"); print("saved plan ids")
asyncio.run(main())
