import type {
	IDataObject,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';

import {
	extractWebhookEventName,
	extractWebhookSignature,
	shouldProcessWebhookEvent,
	verifyHmacSignature,
} from '../shared/helpers';

export class LoginWaTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'LoginWA Trigger',
		name: 'loginWaTrigger',
		icon: 'file:loginwa.svg',
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description:
			'Receive real-time WhatsApp events from LoginWA webhooks with optional HMAC-SHA256 verification',
		defaults: {
			name: 'LoginWA Trigger',
		},
		inputs: [],
		outputs: ['main'],
		credentials: [
			{
				name: 'loginWaApi',
				required: false,
				displayOptions: {
					show: {
						verifySignature: [true],
					},
				},
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'loginwa',
			},
		],
		properties: [
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				default: ['message.incoming'],
				description: 'LoginWA webhook events that should trigger this workflow.',
				options: [
					{
						name: 'All Events (*)',
						value: '*',
						description: 'Trigger on every LoginWA webhook event',
					},
					{
						name: 'Incoming Message (message.incoming)',
						value: 'message.incoming',
						description: 'Triggered when a WhatsApp message is received',
					},
					{
						name: 'Message Status (message.status)',
						value: 'message.status',
						description: 'Triggered when a sent message delivery/read status changes',
					},
					{
						name: 'Message Deleted (message.deleted)',
						value: 'message.deleted',
						description: 'Triggered when a message is deleted',
					},
					{
						name: 'OTP Verified (otp.verified)',
						value: 'otp.verified',
						description: 'Triggered when an OTP or reverse OTP session is verified',
					},
					{
						name: 'OTP Expired (otp.expired)',
						value: 'otp.expired',
						description: 'Triggered when an OTP session expires',
					},
					{
						name: 'Device Status (device.status)',
						value: 'device.status',
						description: 'Triggered when a connected WhatsApp device changes status',
					},
				],
			},
			{
				displayName: 'Verify HMAC Signature',
				name: 'verifySignature',
				type: 'boolean',
				default: false,
				description:
					'Whether to verify the X-LoginWA-Signature HMAC-SHA256 header against the Webhook Secret in your LoginWA API credential. Invalid requests receive HTTP 401.',
			},
			{
				displayName: 'Ignore Group Messages',
				name: 'ignoreGroups',
				type: 'boolean',
				default: true,
				description:
					'Whether to skip message.incoming events sent from WhatsApp groups (sender ending with @g.us).',
			},
		],
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject() as unknown as {
			rawBody?: Buffer | string;
		};
		const res = this.getResponseObject();
		const headers = (this.getHeaderData() ?? {}) as Record<string, unknown>;
		const body = (this.getBodyData() ?? {}) as IDataObject;

		const verifySignature = this.getNodeParameter('verifySignature', false) as boolean;

		if (verifySignature) {
			let webhookSecret: string | undefined;
			try {
				const credentials = await this.getCredentials('loginWaApi');
				webhookSecret = credentials?.webhookSecret as string | undefined;
			} catch {
				webhookSecret = undefined;
			}

			const rawBody: Buffer | string =
				Buffer.isBuffer(req?.rawBody) || typeof req?.rawBody === 'string'
					? req.rawBody
					: JSON.stringify(body);
			const signatureHeader = extractWebhookSignature(headers);

			const isValid = verifyHmacSignature(rawBody, signatureHeader, webhookSecret);
			if (!isValid) {
				res.status(401).json({ error: 'Invalid webhook signature' });
				return {
					noWebhookResponse: true,
				};
			}
		}

		const eventName = extractWebhookEventName(headers, body);
		const configuredEvents = this.getNodeParameter('events', ['message.incoming']) as string[];
		const ignoreGroups = this.getNodeParameter('ignoreGroups', true) as boolean;

		if (!shouldProcessWebhookEvent(eventName, body, configuredEvents, ignoreGroups)) {
			return {
				webhookResponse: {
					ok: true,
					ignored: true,
				},
			};
		}

		const outputPayload: IDataObject = {
			event: eventName || (typeof body.event === 'string' ? body.event : 'unknown'),
			data: (body.data && typeof body.data === 'object' ? body.data : {}) as IDataObject,
			headers: headers as IDataObject,
			body,
		};

		return {
			workflowData: [
				[
					{
						json: outputPayload,
					},
				],
			],
		};
	}
}
