# Compare Meta, Google and X

**Say:** "Using Zoma, compare last week's spend and conversions across Meta, Google and X, and suggest one change per platform. Don't change anything yet."

| Platform | Tool |
|---|---|
| Meta | `zoma_ads_report` with `{"date_preset": "last_7d"}` |
| Google | `call_google_ads_reporting_api` with `mode: "dashboard"` |
| X | `x_ads_read` with LIST_CAMPAIGNS, then GET_STATS |

Your agent puts them in one table. Each platform counts conversions its own way, so compare trends rather than single numbers.

To act on a suggestion, say which one. You see a preview first, and nothing changes until you approve it.
