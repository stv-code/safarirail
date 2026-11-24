# Customer reviews

Customers open /reviews/, enter their public display name, select a rating from 1 to 5, and write their review. Country, travel month, travel year, class, traveller type and booking email are also required. Booking email stays private. Submissions go directly to the moderation queue.

In Supabase Table Editor, open reviews and filter status to pending. Check the display name and comment for private information, spam and abuse. Apply the same criteria to positive and critical reviews. Double-click the status cell and choose approved to publish or rejected to withhold. Save the change and refresh /reviews/ to check the result. Choose pending to remove a published review from the public list and reopen moderation. This clears its approval timestamp and records the transition. Reject known test submissions to keep them out of the queue. A stale review can stay pending until you decide whether it still reflects a real experience. The database records each decision and sets the approval timestamp automatically. The reviews page shows the 24 newest approved reviews. Public form submissions do not receive booking verification.

The existing deployment uses SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY as server-only settings. Fresh installations use supabase/schema.sql followed by supabase/review-links.sql for compatibility with historical verified reviews and moderation auditing.

To enable the moderator dropdown on an existing deployment, run supabase/review-status-dropdown.sql once in the Supabase SQL Editor, then refresh the Table Editor. On a fresh installation apply it after review-links.sql. Then apply supabase/review-details-and-pending.sql before deploying the updated form and API. Existing review statuses and historical fields are preserved.
