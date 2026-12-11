import { createHmac, timingSafeEqual } from 'node:crypto';

export const DEFAULT_BASE_URL = 'https://api.loginwa.com';
export const MAX_BASE64_DECODED_BYTES = 10 * 1024 * 1024;
export const MAX_CHECK_NUMBERS = 20;

export type LoginWaMediaType = 'image' | 'video' | 'document' | 'audio';
export type LoginWaMediaSource = 'binary' | 'url' | 'base64';

export interface SendMediaPayloadParams {
	phone: string;
	mediaType: LoginWaMediaType;
	mediaSource: LoginWaMediaSource;
	mediaUrl?: string;
	mediaBase64?: string;
	caption?: string;
	filename?: string;
	mimetype?: string;
	ptt?: boolean;
	deviceId?: string;
	replyTo?: string;
}

export function normalizeBaseUrl(baseUrl?: string): string {
	const trimmed = (baseUrl ?? '').trim();
	if (!trimmed) {
		return DEFAULT_BASE_URL;
	}
	return trimmed.replace(/\/+$/, '');
}

export function verifyHmacSignature(
	rawBody: Buffer | string,
	signatureHeader: string | undefined,
	secret: string | undefined,
): boolean {
	if (!secret || !signatureHeader) {
		return false;
	}

	const normalized = signatureHeader.trim().replace(/^sha256=/i, '').toLowerCase();
	if (!/^[0-9a-f]{64}$/.test(normalized)) {
		return false;
	}

	const expected = createHmac('sha256', secret).update(rawBody).digest();
	const received = Buffer.from(normalized, 'hex');

	if (expected.length !== received.length) {
		return false;
	}

	return timingSafeEqual(expected, received);
}

export function extractWebhookEventName(
	headers: Record<string, unknown>,
	body: Record<string, unknown>,
): string {
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() === 'x-loginwa-event' && typeof value === 'string' && value.trim()) {
			return value.trim();
		}
	}
	if (typeof body.event === 'string' && body.event.trim()) {
		return body.event.trim();
	}
	return '';
}

export function extractWebhookSignature(headers: Record<string, unknown>): string | undefined {
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() === 'x-loginwa-signature') {
			if (typeof value === 'string') {
				return value;
			}
			if (Array.isArray(value) && typeof value[0] === 'string') {
				return value[0];
			}
		}
	}
	return undefined;
}

export function shouldProcessWebhookEvent(
	eventName: string,
	body: Record<string, unknown>,
	configuredEvents: string[],
	ignoreGroups: boolean,
): boolean {
	const matchesEvent =
		configuredEvents.length === 0 ||
		configuredEvents.includes('*') ||
		(eventName !== '' && configuredEvents.includes(eventName));

	if (!matchesEvent) {
		return false;
	}

	if (ignoreGroups && eventName === 'message.incoming') {
		const data = body.data;
		if (data && typeof data === 'object' && !Array.isArray(data)) {
			const from = (data as Record<string, unknown>).from;
			if (typeof from === 'string' && from.toLowerCase().endsWith('@g.us')) {
				return false;
			}
		}
	}

	return true;
}

export function parsePhonesInput(input: unknown): string[] {
	let rawList: string[];

	if (Array.isArray(input)) {
		rawList = input.map((item) => String(item ?? '').trim());
	} else if (typeof input === 'string') {
		rawList = input.split(/[,;\n]+/).map((item) => item.trim());
	} else {
		rawList = [];
	}

	const phones = rawList.filter((phone) => phone.length > 0);

	if (phones.length === 0) {
		throw new Error('At least 1 phone number is required.');
	}

	if (phones.length > MAX_CHECK_NUMBERS) {
		throw new Error(`A maximum of ${MAX_CHECK_NUMBERS} phone numbers can be checked per request.`);
	}

	return phones;
}

export function stripBase64DataUri(value: string): { base64: string; inferredMimetype?: string } {
	const trimmed = value.trim();
	const dataUriMatch = /^data:([^;,]+);base64,(.+)$/is.exec(trimmed);
	if (dataUriMatch) {
		return {
			inferredMimetype: dataUriMatch[1].trim(),
			base64: dataUriMatch[2].replace(/\s+/g, ''),
		};
	}
	return {
		base64: trimmed.replace(/\s+/g, ''),
	};
}

export function buildSendMediaPayload(params: SendMediaPayloadParams): Record<string, unknown> {
	const phone = params.phone.trim();
	if (!phone) {
		throw new Error('Recipient phone number or JID is required.');
	}

	const payload: Record<string, unknown> = {
		phone,
		type: params.mediaType,
	};

	let mimetype = params.mimetype?.trim() || undefined;

	if (params.mediaSource === 'url') {
		const mediaUrl = (params.mediaUrl ?? '').trim();
		if (!mediaUrl) {
			throw new Error('Media URL is required when Media Source is set to URL.');
		}
		payload.media_url = mediaUrl;
	} else {
		const rawBase64 = (params.mediaBase64 ?? '').trim();
		if (!rawBase64) {
			throw new Error('Base64 media content is required when Media Source is binary or base64.');
		}
		const { base64, inferredMimetype } = stripBase64DataUri(rawBase64);
		const decodedBytes = Buffer.from(base64, 'base64').byteLength;
		if (decodedBytes === 0) {
			throw new Error('Media base64 content is empty or invalid.');
		}
		if (decodedBytes > MAX_BASE64_DECODED_BYTES) {
			throw new Error(
				`Decoded media exceeds the 10 MB LoginWA base64 limit (${decodedBytes} bytes).`,
			);
		}
		payload.media_base64 = base64;
		if (!mimetype && inferredMimetype) {
			mimetype = inferredMimetype;
		}
	}

	if (params.caption !== undefined && params.caption !== '') {
		payload.caption = params.caption;
	}

	if (params.filename !== undefined && params.filename.trim() !== '') {
		payload.filename = params.filename.trim();
	}

	if (mimetype) {
		payload.mimetype = mimetype;
	}

	if (params.mediaType === 'audio' && params.ptt !== undefined) {
		payload.ptt = params.ptt;
	}

	if (params.deviceId !== undefined && params.deviceId.trim() !== '') {
		payload.device_id = params.deviceId.trim();
	}

	if (params.replyTo !== undefined && params.replyTo.trim() !== '') {
		payload.reply_to = params.replyTo.trim();
	}

	return payload;
}
