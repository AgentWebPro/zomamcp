# Meta

Use `meta_ads_read` and `zoma_ads_report` for reads and `meta_ads_write` for guarded campaign, ad set and ad changes.

## Product catalogs

Available in Claude Code, Codex, Cursor and VS Code. Not yet available in ChatGPT or the Claude app.

- Products missing or rejected: `meta_list_catalogs`, then `meta_get_catalog_diagnostics` and `meta_list_product_feeds`.
- Catalog changes follow the same preview and approval rules. The first use can return a link that asks the user to approve two more Meta permissions.
- Product prices are whole numbers in minor units (1299 means 12.99), unlike budgets.
- Before creating a product set, build the filter with `meta_get_suggested_filter` and show the user the sample products.
- A feed rule can't be removed without deleting the whole feed, and deletes can't be undone. Say so before asking for approval.
- Zoma can't create the catalog ad itself yet. The user creates it in Meta Ads Manager.

See the [hosted tool guide](https://api.agentweb.pro/api/meta-toolkit/skill.md) for arguments and limits.
