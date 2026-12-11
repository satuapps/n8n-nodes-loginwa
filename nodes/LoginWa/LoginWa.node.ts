import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import {
	buildSendMediaPayload,
	normalizeBaseUrl,
	parsePhonesInput,
	type LoginWaMediaSource,
	type LoginWaMediaType,
} from '../shared/helpers';

export class LoginWa implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'LoginWA',
		name: 'loginWa',
		icon: 'file:loginwa.svg',
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Send WhatsApp text and media messages, manage OTP and reverse OTP flows, check WhatsApp numbers, and list devices and groups via LoginWA API',
		defaults: {
			name: 'LoginWA',
		},
		inputs: ['main'],
		outputs: ['main'],
		usableAsTool: true,
		credentials: [
			{
				name: 'loginWaApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Message',
						value: 'message',
					},
					{
						name: 'OTP',
						value: 'otp',
					},
					{
						name: 'Number',
						value: 'number',
					},
					{
						name: 'Device',
						value: 'device',
					},
				],
				default: 'message',
			},

			// ----------------------------------
			//         Message Operations
			// ----------------------------------
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['message'],
					},
				},
				options: [
					{
						name: 'Send Text',
						value: 'sendText',
						description: 'Send a text message to a phone number or group JID',
						action: 'Send a text message',
					},
					{
						name: 'Send Media',
						value: 'sendMedia',
						description:
							'Send an image, video, document (PDF), or audio file from binary data, URL, or base64',
						action: 'Send a media message',
					},
					{
						name: 'Get Status',
						value: 'getStatus',
						description: 'Get delivery status and details of a sent message',
						action: 'Get message status',
					},
					{
						name: 'Delete',
						value: 'delete',
						description: 'Delete a previously sent WhatsApp message',
						action: 'Delete a message',
					},
				],
				default: 'sendText',
			},

			// ----------------------------------
			//         OTP Operations
			// ----------------------------------
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['otp'],
					},
				},
				options: [
					{
						name: 'Start OTP',
						value: 'startOtp',
						description: 'Send a WhatsApp OTP verification code to a phone number',
						action: 'Start an OTP session',
					},
					{
						name: 'Verify OTP',
						value: 'verifyOtp',
						description: 'Verify an OTP code against an active session',
						action: 'Verify an OTP code',
					},
					{
						name: 'Start Reverse OTP',
						value: 'startReverseOtp',
						description:
							'Start a user-initiated reverse OTP session where the user sends a code to your WhatsApp number',
						action: 'Start a reverse OTP session',
					},
					{
						name: 'Get Reverse OTP Status',
						value: 'getReverseOtp',
						description: 'Check the status of a reverse OTP session',
						action: 'Get reverse OTP session status',
					},
				],
				default: 'startOtp',
			},

			// ----------------------------------
			//         Number Operations
			// ----------------------------------
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['number'],
					},
				},
				options: [
					{
						name: 'Check',
						value: 'check',
						description: 'Check whether 1 to 20 phone numbers are registered on WhatsApp',
						action: 'Check WhatsApp numbers',
					},
				],
				default: 'check',
			},

			// ----------------------------------
			//         Device Operations
			// ----------------------------------
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: {
					show: {
						resource: ['device'],
					},
				},
				options: [
					{
						name: 'List',
						value: 'list',
						description: 'List connected WhatsApp devices in your LoginWA account',
						action: 'List devices',
					},
					{
						name: 'List Groups',
						value: 'listGroups',
						description: 'List WhatsApp groups for a specific device',
						action: 'List device groups',
					},
				],
				default: 'list',
			},

			// ----------------------------------
			//    Message: sendText / sendMedia / delete
			// ----------------------------------
			{
				displayName: 'Phone or Group JID',
				name: 'phone',
				type: 'string',
				required: true,
				default: '',
				placeholder: '6281234567890',
				description:
					'Recipient phone number in international format (without +) or group JID (e.g. 120363000000000000@g.us).',
				displayOptions: {
					show: {
						resource: ['message'],
						operation: ['sendText', 'sendMedia', 'delete'],
					},
				},
			},
			{
				displayName: 'Message',
				name: 'message',
				type: 'string',
				typeOptions: {
					rows: 4,
				},
				required: true,
				default: '',
				description: 'Text content of the WhatsApp message.',
				displayOptions: {
					show: {
						resource: ['message'],
						operation: ['sendText'],
					},
				},
			},
			{
				displayName: 'Media Type',
				name: 'mediaType',
				type: 'options',
				required: true,
				options: [
					{ name: 'Image', value: 'image' },
					{ name: 'Document (PDF / File)', value: 'document' },
					{ name: 'Video', value: 'video' },
					{ name: 'Audio', value: 'audio' },
				],
				default: 'image',
				displayOptions: {
					show: {
						resource: ['message'],
						operation: ['sendMedia'],
					},
				},
			},
			{
				displayName: 'Media Source',
				name: 'mediaSource',
				type: 'options',
				required: true,
				options: [
					{
						name: 'Binary Data (from Previous Node)',
						value: 'binary',
						description: 'Read a file from n8n binary data and send it as media_base64 (up to 10 MB)',
					},
					{
						name: 'URL',
						value: 'url',
						description: 'Send a publicly accessible HTTPS URL via media_url',
					},
					{
						name: 'Base64 String',
						value: 'base64',
						description: 'Send raw base64 or data URI content via media_base64 (up to 10 MB decoded)',
					},
				],
				default: 'binary',
				displayOptions: {
					show: {
						resource: ['message'],
						operation: ['sendMedia'],
					},
				},
			},
			{
				displayName: 'Binary Property',
				name: 'binaryPropertyName',
				type: 'string',
				required: true,
				default: 'data',
				description: 'Name of the binary property containing the file to send.',
				displayOptions: {
					show: {
						resource: ['message'],
						operation: ['sendMedia'],
						mediaSource: ['binary'],
					},
				},
			},
			{
				displayName: 'Media URL',
				name: 'mediaUrl',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'https://example.com/invoice.pdf',
				description: 'Public URL of the media file to send.',
				displayOptions: {
					show: {
						resource: ['message'],
						operation: ['sendMedia'],
						mediaSource: ['url'],
					},
				},
			},
			{
				displayName: 'Media Base64',
				name: 'mediaBase64',
				type: 'string',
				typeOptions: {
					rows: 4,
				},
				required: true,
				default: '',
				description: 'Base64-encoded file content (or data URI). Up to 10 MB decoded.',
				displayOptions: {
					show: {
						resource: ['message'],
						operation: ['sendMedia'],
						mediaSource: ['base64'],
					},
				},
			},
			{
				displayName: 'Caption',
				name: 'caption',
				type: 'string',
				typeOptions: {
					rows: 2,
				},
				default: '',
				description: 'Optional caption for image, video, or document messages.',
				displayOptions: {
					show: {
						resource: ['message'],
						operation: ['sendMedia'],
						mediaType: ['image', 'video', 'document'],
					},
				},
			},
			{
				displayName: 'Message ID',
				name: 'messageId',
				type: 'string',
				required: true,
				default: '',
				description: 'ID of the WhatsApp message.',
				displayOptions: {
					show: {
						resource: ['message'],
						operation: ['getStatus', 'delete'],
					},
				},
			},
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: {
					show: {
						resource: ['message'],
						operation: ['sendText'],
					},
				},
				options: [
					{
						displayName: 'Device ID',
						name: 'device_id',
						type: 'string',
						default: '',
						description: 'Specific LoginWA device ID to send from.',
					},
					{
						displayName: 'Reply To Message ID',
						name: 'reply_to',
						type: 'string',
						default: '',
						description: 'WhatsApp message ID to quote/reply to.',
					},
				],
			},
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: {
					show: {
						resource: ['message'],
						operation: ['sendMedia'],
					},
				},
				options: [
					{
						displayName: 'Filename',
						name: 'filename',
						type: 'string',
						default: '',
						placeholder: 'invoice.pdf',
						description:
							'Optional filename. When using Binary Data, auto-detected from binary metadata if omitted.',
					},
					{
						displayName: 'MIME Type',
						name: 'mimetype',
						type: 'string',
						default: '',
						placeholder: 'application/pdf',
						description:
							'Optional MIME type. When using Binary Data, auto-detected from binary metadata if omitted.',
					},
					{
						displayName: 'Voice Note (PTT)',
						name: 'ptt',
						type: 'boolean',
						default: false,
						description: 'Whether to send audio as a WhatsApp voice note (audio messages only).',
					},
					{
						displayName: 'Device ID',
						name: 'device_id',
						type: 'string',
						default: '',
						description: 'Specific LoginWA device ID to send from.',
					},
					{
						displayName: 'Reply To Message ID',
						name: 'reply_to',
						type: 'string',
						default: '',
						description: 'WhatsApp message ID to quote/reply to.',
					},
				],
			},
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: {
					show: {
						resource: ['message'],
						operation: ['delete'],
					},
				},
				options: [
					{
						displayName: 'Device ID',
						name: 'device_id',
						type: 'string',
						default: '',
						description: 'Specific LoginWA device ID that sent the message.',
					},
				],
			},

			// ----------------------------------
			//         OTP Parameters
			// ----------------------------------
			{
				displayName: 'Phone',
				name: 'phone',
				type: 'string',
				required: true,
				default: '',
				placeholder: '6281234567890',
				description: 'Recipient phone number for OTP delivery.',
				displayOptions: {
					show: {
						resource: ['otp'],
						operation: ['startOtp'],
					},
				},
			},
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: {
					show: {
						resource: ['otp'],
						operation: ['startOtp'],
					},
				},
				options: [
					{
						displayName: 'Country Code',
						name: 'country_code',
						type: 'string',
						default: '',
						placeholder: 'ID',
						description: 'Optional ISO country code (e.g. ID, US) for local phone normalization.',
					},
					{
						displayName: 'OTP Length',
						name: 'otp_length',
						type: 'number',
						typeOptions: {
							minValue: 4,
							maxValue: 8,
						},
						default: 6,
						description: 'Number of digits in the generated OTP code.',
					},
					{
						displayName: 'Message Template',
						name: 'message_template',
						type: 'string',
						typeOptions: {
							rows: 3,
						},
						default: '',
						placeholder: 'Your verification code is {{code}}',
						description: 'Optional custom OTP message template.',
					},
					{
						displayName: 'Device ID',
						name: 'device_id',
						type: 'string',
						default: '',
						description: 'Specific LoginWA device ID to send the OTP from.',
					},
				],
			},
			{
				displayName: 'Session ID',
				name: 'sessionId',
				type: 'string',
				required: true,
				default: '',
				description: 'OTP or reverse OTP session ID returned when the session was started.',
				displayOptions: {
					show: {
						resource: ['otp'],
						operation: ['verifyOtp', 'getReverseOtp'],
					},
				},
			},
			{
				displayName: 'OTP Code',
				name: 'otpCode',
				type: 'string',
				required: true,
				default: '',
				description: 'OTP code entered by the user.',
				displayOptions: {
					show: {
						resource: ['otp'],
						operation: ['verifyOtp'],
					},
				},
			},
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: {
					show: {
						resource: ['otp'],
						operation: ['startReverseOtp'],
					},
				},
				options: [
					{
						displayName: 'Phone',
						name: 'phone',
						type: 'string',
						default: '',
						placeholder: '6281234567890',
						description: 'Optional expected user phone number.',
					},
					{
						displayName: 'Country Code',
						name: 'country_code',
						type: 'string',
						default: '',
						placeholder: 'ID',
						description: 'Optional ISO country code for phone normalization.',
					},
					{
						displayName: 'Device ID',
						name: 'device_id',
						type: 'string',
						default: '',
						description: 'Specific LoginWA device ID to receive the reverse OTP message.',
					},
				],
			},

			// ----------------------------------
			//         Number Parameters
			// ----------------------------------
			{
				displayName: 'Phones',
				name: 'phones',
				type: 'string',
				required: true,
				default: '',
				placeholder: '6281234567890, 6289876543210',
				description:
					'Comma-separated list or array expression of 1 to 20 phone numbers to check on WhatsApp.',
				displayOptions: {
					show: {
						resource: ['number'],
						operation: ['check'],
					},
				},
			},
			{
				displayName: 'Additional Fields',
				name: 'additionalFields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: {
					show: {
						resource: ['number'],
						operation: ['check'],
					},
				},
				options: [
					{
						displayName: 'Device ID',
						name: 'device_id',
						type: 'string',
						default: '',
						description: 'Specific LoginWA device ID to run the check from.',
					},
				],
			},

			// ----------------------------------
			//         Device Parameters
			// ----------------------------------
			{
				displayName: 'Device ID',
				name: 'deviceId',
				type: 'string',
				required: true,
				default: '',
				description: 'ID of the LoginWA device whose WhatsApp groups you want to list.',
				displayOptions: {
					show: {
						resource: ['device'],
						operation: ['listGroups'],
					},
				},
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		const credentials = await this.getCredentials('loginWaApi');
		const baseUrl = normalizeBaseUrl(credentials?.baseUrl as string | undefined);

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;

				let requestOptions: IHttpRequestOptions;

				if (resource === 'message') {
					if (operation === 'sendText') {
						const phone = (this.getNodeParameter('phone', i) as string).trim();
						const message = this.getNodeParameter('message', i) as string;
						const additionalFields = this.getNodeParameter('additionalFields', i, {}) as IDataObject;

						const body: IDataObject = {
							phone,
							type: 'text',
							message,
						};

						if (typeof additionalFields.device_id === 'string' && additionalFields.device_id.trim()) {
							body.device_id = additionalFields.device_id.trim();
						}
						if (typeof additionalFields.reply_to === 'string' && additionalFields.reply_to.trim()) {
							body.reply_to = additionalFields.reply_to.trim();
						}

						requestOptions = {
							method: 'POST',
							url: `${baseUrl}/api/v1/messages/send`,
							body,
							json: true,
						};
					} else if (operation === 'sendMedia') {
						const phone = this.getNodeParameter('phone', i) as string;
						const mediaType = this.getNodeParameter('mediaType', i) as LoginWaMediaType;
						const mediaSource = this.getNodeParameter('mediaSource', i) as LoginWaMediaSource;
						const caption =
							mediaType === 'audio' ? undefined : (this.getNodeParameter('caption', i, '') as string);
						const additionalFields = this.getNodeParameter('additionalFields', i, {}) as IDataObject;

						let mediaUrl: string | undefined;
						let mediaBase64: string | undefined;
						let filename =
							typeof additionalFields.filename === 'string' ? additionalFields.filename : undefined;
						let mimetype =
							typeof additionalFields.mimetype === 'string' ? additionalFields.mimetype : undefined;

						if (mediaSource === 'binary') {
							const binaryPropertyName = this.getNodeParameter(
								'binaryPropertyName',
								i,
								'data',
							) as string;
							const binaryItem = items[i]?.binary?.[binaryPropertyName];
							const buffer = await this.helpers.getBinaryDataBuffer(i, binaryPropertyName);
							mediaBase64 = buffer.toString('base64');

							if (!filename?.trim() && binaryItem?.fileName) {
								filename = binaryItem.fileName;
							}
							if (!mimetype?.trim() && binaryItem?.mimeType) {
								mimetype = binaryItem.mimeType;
							}
						} else if (mediaSource === 'url') {
							mediaUrl = this.getNodeParameter('mediaUrl', i) as string;
						} else {
							mediaBase64 = this.getNodeParameter('mediaBase64', i) as string;
						}

						const body = buildSendMediaPayload({
							phone,
							mediaType,
							mediaSource,
							mediaUrl,
							mediaBase64,
							caption,
							filename,
							mimetype,
							ptt: typeof additionalFields.ptt === 'boolean' ? additionalFields.ptt : undefined,
							deviceId:
								typeof additionalFields.device_id === 'string'
									? additionalFields.device_id
									: undefined,
							replyTo:
								typeof additionalFields.reply_to === 'string'
									? additionalFields.reply_to
									: undefined,
						});

						requestOptions = {
							method: 'POST',
							url: `${baseUrl}/api/v1/messages/send`,
							body,
							json: true,
						};
					} else if (operation === 'getStatus') {
						const messageId = (this.getNodeParameter('messageId', i) as string).trim();
						requestOptions = {
							method: 'GET',
							url: `${baseUrl}/api/v1/messages/${encodeURIComponent(messageId)}`,
							json: true,
						};
					} else if (operation === 'delete') {
						const messageId = (this.getNodeParameter('messageId', i) as string).trim();
						const phone = (this.getNodeParameter('phone', i) as string).trim();
						const additionalFields = this.getNodeParameter('additionalFields', i, {}) as IDataObject;

						const body: IDataObject = {
							message_id: messageId,
							phone,
						};
						if (typeof additionalFields.device_id === 'string' && additionalFields.device_id.trim()) {
							body.device_id = additionalFields.device_id.trim();
						}

						requestOptions = {
							method: 'POST',
							url: `${baseUrl}/api/v1/messages/delete`,
							body,
							json: true,
						};
					} else {
						throw new NodeOperationError(this.getNode(), `Unsupported message operation: ${operation}`, {
							itemIndex: i,
						});
					}
				} else if (resource === 'otp') {
					if (operation === 'startOtp') {
						const phone = (this.getNodeParameter('phone', i) as string).trim();
						const additionalFields = this.getNodeParameter('additionalFields', i, {}) as IDataObject;

						const body: IDataObject = { phone };
						if (
							typeof additionalFields.country_code === 'string' &&
							additionalFields.country_code.trim()
						) {
							body.country_code = additionalFields.country_code.trim();
						}
						if (typeof additionalFields.otp_length === 'number') {
							body.otp_length = additionalFields.otp_length;
						}
						if (
							typeof additionalFields.message_template === 'string' &&
							additionalFields.message_template.trim()
						) {
							body.message_template = additionalFields.message_template;
						}
						if (typeof additionalFields.device_id === 'string' && additionalFields.device_id.trim()) {
							body.device_id = additionalFields.device_id.trim();
						}

						requestOptions = {
							method: 'POST',
							url: `${baseUrl}/api/v1/auth/start`,
							body,
							json: true,
						};
					} else if (operation === 'verifyOtp') {
						const sessionId = (this.getNodeParameter('sessionId', i) as string).trim();
						const otpCode = (this.getNodeParameter('otpCode', i) as string).trim();

						requestOptions = {
							method: 'POST',
							url: `${baseUrl}/api/v1/auth/verify`,
							body: {
								session_id: sessionId,
								otp_code: otpCode,
							},
							json: true,
						};
					} else if (operation === 'startReverseOtp') {
						const additionalFields = this.getNodeParameter('additionalFields', i, {}) as IDataObject;
						const body: IDataObject = {};

						if (typeof additionalFields.phone === 'string' && additionalFields.phone.trim()) {
							body.phone = additionalFields.phone.trim();
						}
						if (
							typeof additionalFields.country_code === 'string' &&
							additionalFields.country_code.trim()
						) {
							body.country_code = additionalFields.country_code.trim();
						}
						if (typeof additionalFields.device_id === 'string' && additionalFields.device_id.trim()) {
							body.device_id = additionalFields.device_id.trim();
						}

						requestOptions = {
							method: 'POST',
							url: `${baseUrl}/api/v1/auth/reverse/start`,
							body,
							json: true,
						};
					} else if (operation === 'getReverseOtp') {
						const sessionId = (this.getNodeParameter('sessionId', i) as string).trim();
						requestOptions = {
							method: 'GET',
							url: `${baseUrl}/api/v1/auth/reverse/${encodeURIComponent(sessionId)}`,
							json: true,
						};
					} else {
						throw new NodeOperationError(this.getNode(), `Unsupported OTP operation: ${operation}`, {
							itemIndex: i,
						});
					}
				} else if (resource === 'number') {
					if (operation === 'check') {
						const rawPhones = this.getNodeParameter('phones', i);
						const phones = parsePhonesInput(rawPhones);
						const additionalFields = this.getNodeParameter('additionalFields', i, {}) as IDataObject;

						const body: IDataObject = { phones };
						if (typeof additionalFields.device_id === 'string' && additionalFields.device_id.trim()) {
							body.device_id = additionalFields.device_id.trim();
						}

						requestOptions = {
							method: 'POST',
							url: `${baseUrl}/api/v1/numbers/check`,
							body,
							json: true,
						};
					} else {
						throw new NodeOperationError(this.getNode(), `Unsupported number operation: ${operation}`, {
							itemIndex: i,
						});
					}
				} else if (resource === 'device') {
					if (operation === 'list') {
						requestOptions = {
							method: 'GET',
							url: `${baseUrl}/api/v1/devices`,
							json: true,
						};
					} else if (operation === 'listGroups') {
						const deviceId = (this.getNodeParameter('deviceId', i) as string).trim();
						requestOptions = {
							method: 'GET',
							url: `${baseUrl}/api/v1/devices/${encodeURIComponent(deviceId)}/groups`,
							json: true,
						};
					} else {
						throw new NodeOperationError(this.getNode(), `Unsupported device operation: ${operation}`, {
							itemIndex: i,
						});
					}
				} else {
					throw new NodeOperationError(this.getNode(), `Unsupported resource: ${resource}`, {
						itemIndex: i,
					});
				}

				const responseData = await this.helpers.httpRequestWithAuthentication.call(
					this,
					'loginWaApi',
					requestOptions,
				);

				if (Array.isArray(responseData)) {
					for (const entry of responseData) {
						returnData.push({
							json: (entry && typeof entry === 'object' ? entry : { data: entry }) as IDataObject,
							pairedItem: { item: i },
						});
					}
				} else {
					returnData.push({
						json: (responseData && typeof responseData === 'object'
							? responseData
							: { data: responseData }) as IDataObject,
						pairedItem: { item: i },
					});
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: {
							error: error instanceof Error ? error.message : String(error),
						},
						pairedItem: { item: i },
					});
					continue;
				}
				if (error instanceof NodeOperationError) {
					throw error;
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
