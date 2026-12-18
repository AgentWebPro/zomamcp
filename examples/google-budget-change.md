# Change a Google Ads budget

**Say:** "Using Zoma, raise the budget of my best Google Ads campaign by 10%. Show me the preview and wait for my approval."

1. Your agent finds the best campaign and the budget it uses in one `call_google_ads_reporting_api` query (mode `raw`), so it can't pick a budget with a similar name:
   `SELECT campaign.name, campaign.campaign_budget, campaign_budget.amount_micros, metrics.conversions, metrics.cost_micros FROM campaign WHERE segments.date DURING LAST_30_DAYS`
   `campaign_budget.amount_micros` is the current daily budget: divide by 1,000,000 (50000000 is 50.00), then add 10%.
2. It calls `google_ads_write` without `confirm`:

```json
{ "customer_id": "1234567890", "entity_type": "BUDGET", "action": "UPDATE",
  "budget_resource_name": "customers/1234567890/campaignBudgets/111", "amount": 55 }
```

3. Zoma returns a preview and a `preview_token`. Nothing has changed yet. If several campaigns share this budget, the preview says how many.
4. **You approve.**
5. Your agent repeats the same call with `"confirm": true` and the `preview_token`.
6. Zoma reads the budget back from Google. It's done when the result says `verification: CONFIRMED`.

Amounts are in your account's currency: `55` means 55.00 a day.
