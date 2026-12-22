# Phone notifications

1. Apply database/migrations/20261222_church_push.sql to Supabase with pg_net available. The trigger uses the Expo push endpoint without an access token. If Expo push security is enabled, configure server-side authorization before rollout.
2. For Android, register com.anonymous.graceconnect in Firebase. Provide the matching google-services.json as mobile/google-services.json locally or set GOOGLE_SERVICES_JSON to an EAS file variable containing it. Configure the Firebase Cloud Messaging v1 service account in EAS credentials. Keep the service account key out of the app.
3. Configure Apple push credentials in EAS for com.graceconnect.app. Build and install a fresh native app for each target using the mobile directory. Existing installations need a native update. Expo Go skips registration.
4. Sign in, select a church and allow notifications. Background the app and add an announcement and a church prayer from another device. Check the notification shade, then repeat with the app closed. Verify that an unrelated member receives no private prayer alert. Foreground alerts retain the existing in-app banner.

Registration follows the active church and Supabase session. Delivery is best effort. The trigger queues batches of up to 100 through pg_net and does not retry failures or process Expo receipts.
