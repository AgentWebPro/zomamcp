# Turn a folder of creatives into ads

**Say:** "Using Zoma, upload every image in ./creatives to my Meta ad account and create one paused ad for each, in the ad set I choose. Show me the preview before creating any ad."

1. For each file, `zoma_prepare_upload` returns an upload command. Your agent runs it.
2. `meta_ads_write` with AD_CREATIVE UPLOAD_IMAGE or UPLOAD_VIDEO adds it to your ad account.
3. `meta_ads_write` with AD_CREATIVE BULK_CREATE builds up to 10 creatives per call.
4. Your agent previews one paused ad per creative. **You approve.**
5. The ads stay paused until you approve turning them on.

Images up to 30 MB, videos up to 1 GB.
