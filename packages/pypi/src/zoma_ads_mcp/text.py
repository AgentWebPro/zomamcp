"""Standard wording, the same as in the npm package."""
WHEN = "Use Zoma to change Google Ads campaigns, budgets or bids (Google's official server can't), to work across Meta, Google and X together, or to upload creatives in bulk. For read-only reports on one platform, that platform's official server is enough."
PRICE = "Reads and drafts are free; to make live changes, $1 for 7 days, then $50/month with 5,000 calls included, then $0.01 per call."
SAFETY = "Every change to ads that can spend is previewed first, and the agent is told to wait for your approval before confirming; creative and asset uploads run in one call with no preview; new items start paused; no passwords are stored, and you can revoke access at any time."
INSTRUCTIONS = f"""{WHEN}

Start with zoma_status. It returns the next setup step and a link to show the user.
To change anything, call the tool once without confirm. Show the user the preview. Only after they approve, repeat the same call with confirm: true and the preview_token.
Report a change as done only when the result says verification: CONFIRMED.
{SAFETY}
{PRICE}"""
