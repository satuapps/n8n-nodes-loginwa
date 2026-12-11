# n8n-nodes-loginwa

Official n8n community nodes for the [LoginWA](https://loginwa.com) WhatsApp API.

Send WhatsApp text messages, images, PDFs, videos, and audio (from n8n binary data, URLs, or base64), run OTP and reverse OTP verification flows, check WhatsApp number registration, list devices and groups, and trigger workflows from HMAC-verified WhatsApp webhooks.

> **Note:** LoginWA is a managed, unofficial WhatsApp Web gateway (not the official Meta Cloud API). It includes a free tier of 100 messages/month for testing and small automations. See [Pricing](https://loginwa.com/pricing) for current plan limits.

## Installation

### In n8n (Recommended)

1. Open your n8n instance and go to **Settings -> Community Nodes**.
2. Click **Install a community node**.
3. Enter `n8n-nodes-loginwa` and confirm installation.

### Self-Hosted / Manual

```bash
npm install n8n-nodes-loginwa
```

Requires Node.js `>=18.17.0` and an active [LoginWA](https://loginwa.com) account.

## Credentials

Create a **LoginWA API** credential in n8n:

- **API Key** (required): Bearer API key from your LoginWA dashboard.
- **Base URL**: Defaults to `https://api.loginwa.com`.
- **Webhook Secret** (optional): HMAC-SHA256 secret used by the **LoginWA Trigger** node to verify the `X-LoginWA-Signature` header.

Use the built-in credential test button in n8n to verify your API key against `GET /api/v1/devices`.

## Nodes Included

### 1. LoginWA (Action Node & AI Agent Tool)

The **LoginWA** node has `usableAsTool: true`, so it can be attached directly as a tool to n8n AI Agent workflows.

#### Resources & Operations

- **Message**
  - **Send Text** (`POST /api/v1/messages/send`): Send text to a phone number or group JID (`@g.us`), with optional `device_id` and `reply_to`.
  - **Send Media** (`POST /api/v1/messages/send`): Send `image`, `document` (PDF/file), `video`, or `audio` (with optional `ptt` voice note flag) from **Binary Data**, **URL**, or **Base64**.
  - **Get Status** (`GET /api/v1/messages/{messageId}`): Retrieve delivery status for a sent message.
  - **Delete** (`POST /api/v1/messages/delete`): Delete a sent message by `message_id` and `phone`.
- **OTP**
  - **Start OTP** (`POST /api/v1/auth/start`): Send an OTP code with optional `country_code`, `otp_length`, `message_template`, and `device_id`.
  - **Verify OTP** (`POST /api/v1/auth/verify`): Verify `session_id` and `otp_code`.
  - **Start Reverse OTP** (`POST /api/v1/auth/reverse/start`): Start a user-initiated reverse OTP session.
  - **Get Reverse OTP Status** (`GET /api/v1/auth/reverse/{sessionId}`): Poll reverse OTP session status.
- **Number**
  - **Check** (`POST /api/v1/numbers/check`): Check 1 to 20 phone numbers (comma-separated string or array expression) for WhatsApp registration.
- **Device**
  - **List** (`GET /api/v1/devices`): List connected WhatsApp devices.
  - **List Groups** (`GET /api/v1/devices/{deviceId}/groups`): List WhatsApp groups for a device.

#### Sending Binary Files (PDFs, Images, Audio) to WhatsApp

To send a file generated or downloaded earlier in your workflow (for example from Google Drive, HTTP Request, or Read/Write Files from Disk):

1. Select **Message -> Send Media**.
2. Set **Media Type** to `Document (PDF / File)`, `Image`, `Video`, or `Audio`.
3. Set **Media Source** to **Binary Data (from Previous Node)** and enter the **Binary Property** name (usually `data`).
4. The node reads the binary buffer via `getBinaryDataBuffer`, encodes it as `media_base64` (up to 10 MB decoded), and automatically populates `filename` and `mimetype` from the binary item metadata unless overridden in **Additional Fields**.

`media_url` and `media_base64` are strictly mutually exclusive per the LoginWA API specification.

### 2. LoginWA Trigger (Webhook Trigger Node)

Receive real-time WhatsApp events from LoginWA webhooks.

#### Setup

1. Add the **LoginWA Trigger** node to your workflow and copy its Production (or Test) Webhook URL (`POST .../loginwa`).
2. Paste the URL into your LoginWA dashboard webhook settings.
3. Choose the **Events** you want to receive:
   - `*` (All Events)
   - `message.incoming` (default)
   - `message.status`
   - `message.deleted`
   - `otp.verified`
   - `otp.expired`
   - `device.status`
4. **Ignore Group Messages** is enabled by default to skip `message.incoming` events where `data.from` ends with `@g.us`.

#### HMAC-SHA256 Webhook Verification

To protect your webhook endpoint:

1. Paste your LoginWA webhook secret into the **Webhook Secret** field of your **LoginWA API** credential.
2. Enable **Verify HMAC Signature** on the **LoginWA Trigger** node and select that credential.
3. Incoming requests are verified against `X-LoginWA-Signature` using `crypto.timingSafeEqual` (supports both raw lowercase hex and `sha256=` prefixed signatures). Requests with missing or invalid signatures are rejected with HTTP `401`.

## Links

- Website: https://loginwa.com
- Integrations: https://loginwa.com/integrations
- API Documentation: https://loginwa.com/docs
- Pricing: https://loginwa.com/pricing
- Source & Issues: https://github.com/satuapps/n8n-nodes-loginwa

## License

MIT
