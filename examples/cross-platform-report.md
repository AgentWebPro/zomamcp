# Compare Meta, Google and X

**Say:** "Using Zoma, compare last week's spend and conversions across Meta, Google and X, and suggest one change per platform. Don't change anything yet."

| Platform | Tool |
|---|---|
| Meta | `zoma_ads_report` with `{"date_preset": "last_7d"}` |
| Google | `call_google_ads_reporting_api` with `{"customer_id": "...", "mode": "dashboard", "date_preset": "LAST_7_DAYS"}`. Without `date_preset` it returns 30 days. |
| X | `x_ads_read` with LIST_CAMPAIGNS, then GET_STATS with `start_date`, an `end_date` one day after the last day wanted (it is not included), and `metric_groups` `["BILLING", "WEB_CONVERSION"]`. Without `WEB_CONVERSION` there are no conversions in the answer. Money fields ending in `_local_micro` are millionths: divide by 1,000,000. |

Your agent puts them in one table. Each platform counts conversions its own way, so compare trends rather than single numbers. The accounts can bill in different currencies: show each amount with its currency and do not add different currencies together.

To act on a suggestion, say which one. You see a preview first, and nothing changes until you approve it.
