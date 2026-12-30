# Phone notifications

1. Apply database/migrations/20261222_church_push.sql to Supabase with pg_net available. The trigger uses the Expo push endpoint without an access token. If Expo push security is enabled, configure server-side authorization before rollout.
2. For Android, register com.anonymous.graceconnect in Firebase. Provide the matching google-services.json as mobile/google-services.json locally or set GOOGLE_SERVICES_JSON to an EAS file variable containing it. Configure the Firebase Cloud Messaging v1 service account in EAS credentials. Keep the service account key out of the app.
3. Configure Apple push credentials in EAS for com.graceconnect.app. Build and install a fresh native app for each target using the mobile directory. Existing installations need a native update. Expo Go skips registration.
4. Sign in, select a church and allow notifications. Background the app and add an announcement and a church prayer from another device. Check the notification shade, then repeat with the app closed. Verify that an unrelated member receives no private prayer alert. Foreground alerts retain the existing in-app banner.

Registration follows the active church and Supabase session. Delivery is best effort. The trigger queues batches of up to 100 through pg_net and does not retry failures or process Expo receipts.

## In-app meeting invitations

### Faithly Meet on iPhone and Android

Use the built-in WebRTC provider for an embedded call inside Faithly. No browser handoff or separate video account is needed. Both devices must run the updated JavaScript with React Native WebView available.

1. Apply the church push migration and then `database/migrations/20261228_meeting_push.sql` for meeting notifications. Use a test church while testing. Starting a meeting creates a real announcement.
2. Deploy one instance of the updated backend with `MEETING_PROVIDER=webrtc`. Serve the API and /faithly/room/ on the same trusted HTTPS origin and forward WebSocket upgrades at /faithly/signal. The backend Dockerfile includes the room assets. The Render blueprint sets the provider for new deployments. Set it manually for an existing service.
3. For different networks, configure a self-hosted coturn relay with REST authentication. Set `MEETING_TURN_URL` to comma-separated TURN URLs and `MEETING_TURN_SECRET` to the matching shared secret on the backend only. Without the relay, calls rely on direct network connectivity. Participants may learn each other's network addresses.
4. Point the app at the deployed API. For Expo Go with local Metro, set `EXPO_PUBLIC_MEETING_API_URL=https://your-api.example.org/api/v1` in mobile/.env.local using your real API hostname. Use the same database and authentication project as the main API. Restart Metro. Installed apps built without WebView require a rebuild.
5. With two separate church accounts, start a meeting on one phone and join by code on the other. Enable the microphone and camera separately and grant permissions. Check sound and video both ways, turn each off, then test Leave and End for all. Verify on physical iOS and Android devices before rollout. Keep the app in the foreground.

Rooms support four people for four hours. Signaling state is in memory. Restarting the API ends active calls and can leave expired room links visible until their announcements expire. For the alternative native LiveKit setup below, use MEETING_PROVIDER=livekit.

### LiveKit local Windows testing

On a workstation with the LiveKit Windows executable and private configuration in `backend/.local-video`, start the video server with `npm run video:local` from `backend`. Keep that terminal open and run the API and Expo in separate terminals. The local configuration uses `NODE_ENV=development` and `LIVEKIT_URL=ws://127.0.0.1:7880` with matching credentials in the backend environment. Only use this mode on the server computer. Open the web app through localhost in two browser profiles and use separate accounts from the same church. Start a local test meeting, share the code and enter it in the other profile. The server keeps the invitation in the local room metadata and sends no church announcement.

### LiveKit meetings across devices

Faithly uses LiveKit for audio and video inside the app. Configure a LiveKit Cloud project or a self-hosted server. Set the following variables only on the backend, then restart the backend when ready for rollout.

- `LIVEKIT_URL` is the secure WebSocket URL, for example `wss://video.example.org`. The backend also uses HTTPS on the same host for room management.
- `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` are the server credentials. Keep them out of the mobile app, repository, and push payloads.

Apply `database/migrations/20261228_meeting_push.sql` after the church push migration. It updates the existing trigger function in place. Keep the original announcement and prayer triggers. The meeting migration can be reapplied if the earlier link-based version was installed. Use a fresh native build containing the WebRTC plugins. Expo Go and older APKs cannot host or join these calls.

An admin chooses **New meeting** and **Start meeting & notify church**. The backend creates a room before publishing the announcement. Members join from a tap or by entering the announcement ID as a code. The backend checks active membership, the church, the invitation and room availability before issuing a five-minute join token. Leaving disconnects one participant. The host's **End for everyone** closes the room and removes the invitation. If everyone leaves without ending, the room expires after five minutes and a stale invitation may remain until the announcement expires.

For a device test use an admin and a member in a test church. Confirm that mic and camera start off. Check two-way audio and video after enabling both, then leave and rejoin. Test a notification tap in the foreground, background and after closing the app. Confirm an unrelated church cannot join with the same code. End the room as host and confirm that the former invitation cannot reconnect. Check provider capacity, usage costs and a full-duration call before relying on it for long services.
### Testing a signed development app on iPhone

Expo Go cannot load the native LiveKit module. For an internal EAS build, connect an Apple Developer team, register the iPhone with `eas device:create` and include the device in the provisioning profile. From `mobile`, the build command is `eas build --platform ios --profile development`. Install the signed app and enable Developer Mode on the phone.

1. On a trusted private Wi-Fi network, connect the Windows computer and the iPhone to the same subnet. The test setup uses unencrypted local signaling. Do not use public Wi-Fi.
2. Keep the local development API running with the loopback credentials described above. Run `npm run video:iphone` in `backend`. This uses the workstation's private LiveKit binary and local configuration. The helper checks for a Windows Private Wi-Fi profile and starts a separate server on TCP 7890 and UDP 7892. It stops if the private network changes.
3. From `mobile`, start Metro with `npm run start:iphone`. Allow local network access in Faithly. The phone must reach the API on TCP 3000, Metro on TCP 8081 and the two media ports. This setup does not change firewall settings.
4. Refresh Meetings on the computer and phone. Both should show Wi-Fi test mode. Use two accounts in the same church and share the host's meeting code. Verify microphone and camera in both directions. Church announcements stay off during local testing. Stop the Wi-Fi helper with Ctrl+C and refresh Meetings to return to desktop-only mode.
