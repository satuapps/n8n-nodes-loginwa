import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const pkg = JSON.parse(readFileSync(resolve(rootDir, 'package.json'), 'utf8'));
const { LoginWaApi } = require(resolve(rootDir, 'dist/credentials/LoginWaApi.credentials.js'));
const { LoginWa } = require(resolve(rootDir, 'dist/nodes/LoginWa/LoginWa.node.js'));
const { LoginWaTrigger } = require(resolve(rootDir, 'dist/nodes/LoginWaTrigger/LoginWaTrigger.node.js'));
const {
	buildSendMediaPayload,
	parsePhonesInput,
	shouldProcessWebhookEvent,
	verifyHmacSignature,
} = require(resolve(rootDir, 'dist/nodes/shared/helpers.js'));

function createMockExecuteContext({
	items = [{ json: {} }],
	params = {},
	credentials = { apiKey: 'test-key', baseUrl: 'https://api.loginwa.com' },
	binaryBuffers = {},
	httpResponse = { ok: true },
	continueOnFail = false,
	httpError = null,
}) {
	const requests = [];

	const context = {
		getInputData: () => items,
		getCredentials: async (name) => {
			assert.equal(name, 'loginWaApi');
			return credentials;
		},
		getNodeParameter: (name, _itemIndex, fallback) => {
			if (Object.prototype.hasOwnProperty.call(params, name)) {
				return params[name];
			}
			return fallback;
		},
		getNode: () => ({ name: 'LoginWA', type: 'n8n-nodes-loginwa.loginWa' }),
		continueOnFail: () => continueOnFail,
		helpers: {
			httpRequestWithAuthentication: async function (credName, options) {
				assert.equal(credName, 'loginWaApi');
				requests.push(options);
				if (httpError) {
					throw httpError;
				}
				return typeof httpResponse === 'function' ? httpResponse(options) : httpResponse;
			},
			getBinaryDataBuffer: async (_itemIndex, propertyName) => {
				if (!binaryBuffers[propertyName]) {
					throw new Error(`Missing binary property: ${propertyName}`);
				}
				return binaryBuffers[propertyName];
			},
		},
	};

	return { context, requests };
}

function createMockWebhookContext({
	headers = {},
	body = {},
	rawBody = undefined,
	params = {},
	credentials = { apiKey: 'test-key', baseUrl: 'https://api.loginwa.com', webhookSecret: 'whsec_test' },
}) {
	const responseState = {
		statusCode: null,
		jsonPayload: null,
	};

	const res = {
		status(code) {
			responseState.statusCode = code;
			return this;
		},
		json(payload) {
			responseState.jsonPayload = payload;
			return this;
		},
	};

	const req = rawBody !== undefined ? { rawBody } : {};

	const context = {
		getRequestObject: () => req,
		getResponseObject: () => res,
		getHeaderData: () => headers,
		getBodyData: () => body,
		getCredentials: async (name) => {
			assert.equal(name, 'loginWaApi');
			return credentials;
		},
		getNodeParameter: (name, fallback) => {
			if (Object.prototype.hasOwnProperty.call(params, name)) {
				return params[name];
			}
			return fallback;
		},
	};

	return { context, responseState };
}

test('dist exports and package.json n8n paths + SVG icons exist', () => {
	assert.equal(pkg.name, 'n8n-nodes-loginwa');
	assert.equal(pkg.n8n.n8nNodesApiVersion, 1);

	for (const relPath of [...pkg.n8n.credentials, ...pkg.n8n.nodes]) {
		const fullPath = resolve(rootDir, relPath);
		assert.equal(existsSync(fullPath), true, `Expected compiled artifact to exist: ${relPath}`);
	}

	assert.equal(existsSync(resolve(rootDir, 'dist/nodes/LoginWa/loginwa.svg')), true);
	assert.equal(existsSync(resolve(rootDir, 'dist/nodes/LoginWaTrigger/loginwa.svg')), true);

	const cred = new LoginWaApi();
	assert.equal(cred.name, 'loginWaApi');
	assert.equal(cred.displayName, 'LoginWA API');
	assert.equal(cred.documentationUrl, 'https://loginwa.com/docs');
	assert.equal(cred.test.request.url, '/api/v1/devices');

	const node = new LoginWa();
	assert.equal(node.description.name, 'loginWa');
	assert.equal(node.description.usableAsTool, true);

	const trigger = new LoginWaTrigger();
	assert.equal(trigger.description.name, 'loginWaTrigger');
	assert.equal(trigger.description.webhooks[0].path, 'loginwa');
});

test('verifyHmacSignature validates raw hex, sha256= prefix, rejects tampered/invalid/missing', () => {
	const secret = 'super-secret-key';
	const rawBody = JSON.stringify({ event: 'message.incoming', data: { from: '628123@lid', message: 'hi' } });
	const digest = createHmac('sha256', secret).update(rawBody).digest('hex');

	assert.equal(verifyHmacSignature(rawBody, digest, secret), true);
	assert.equal(verifyHmacSignature(Buffer.from(rawBody, 'utf8'), `sha256=${digest}`, secret), true);
	assert.equal(verifyHmacSignature(rawBody, `SHA256=${digest.toUpperCase()}`, secret), true);

	assert.equal(verifyHmacSignature(rawBody, '0'.repeat(64), secret), false);
	assert.equal(verifyHmacSignature(rawBody, 'not-even-hex', secret), false);
	assert.equal(verifyHmacSignature(`${rawBody} `, digest, secret), false);
	assert.equal(verifyHmacSignature(rawBody, digest, ''), false);
	assert.equal(verifyHmacSignature(rawBody, digest, undefined), false);
	assert.equal(verifyHmacSignature(rawBody, undefined, secret), false);
});

test('shouldProcessWebhookEvent handles event filters, wildcard, and @g.us group filtering', () => {
	const directMsg = { event: 'message.incoming', data: { from: '6281234567890@lid', message: 'hello' } };
	const phoneMsg = { event: 'message.incoming', data: { from: '6281234567890', message: 'hello' } };
	const groupMsg = { event: 'message.incoming', data: { from: '120363012345678901@g.us', message: 'hi group' } };
	const statusEvt = { event: 'message.status', data: { message_id: 'm1', status: 'read' } };

	assert.equal(shouldProcessWebhookEvent('message.incoming', directMsg, ['message.incoming'], true), true);
	assert.equal(shouldProcessWebhookEvent('message.incoming', phoneMsg, ['message.incoming'], true), true);
	assert.equal(shouldProcessWebhookEvent('message.incoming', groupMsg, ['message.incoming'], true), false);
	assert.equal(shouldProcessWebhookEvent('message.incoming', groupMsg, ['message.incoming'], false), true);

	assert.equal(shouldProcessWebhookEvent('message.status', statusEvt, ['message.incoming'], true), false);
	assert.equal(shouldProcessWebhookEvent('message.status', statusEvt, ['*'], true), true);
	assert.equal(shouldProcessWebhookEvent('message.incoming', groupMsg, ['*'], true), false);
});

test('parsePhonesInput and buildSendMediaPayload validation rules', () => {
	assert.deepEqual(parsePhonesInput(' 628111 , 628222\n628333 '), ['628111', '628222', '628333']);
	assert.deepEqual(parsePhonesInput([' 628111 ', '628222']), ['628111', '628222']);
	assert.throws(() => parsePhonesInput('  ,  '), /At least 1 phone number/);
	assert.throws(() => parsePhonesInput(Array.from({ length: 21 }, (_, idx) => `628000${idx}`)), /maximum of 20/);

	const dataUriPayload = buildSendMediaPayload({
		phone: '628123',
		mediaType: 'image',
		mediaSource: 'base64',
		mediaBase64: `data:image/png;base64,${Buffer.from('fake-png').toString('base64')}`,
	});
	assert.equal(dataUriPayload.mimetype, 'image/png');
	assert.equal(dataUriPayload.media_base64, Buffer.from('fake-png').toString('base64'));
	assert.equal(Object.prototype.hasOwnProperty.call(dataUriPayload, 'media_url'), false);
});

test('LoginWa.execute() sends text message', async () => {
	const node = new LoginWa();
	const { context, requests } = createMockExecuteContext({
		params: {
			resource: 'message',
			operation: 'sendText',
			phone: '6281234567890',
			message: 'Hello from n8n!',
			additionalFields: { device_id: 'dev_1', reply_to: 'msg_0' },
		},
		httpResponse: { id: 'msg_123', status: 'queued' },
	});

	const result = await node.execute.call(context);
	assert.equal(requests.length, 1);
	assert.equal(requests[0].method, 'POST');
	assert.equal(requests[0].url, 'https://api.loginwa.com/api/v1/messages/send');
	assert.deepEqual(requests[0].body, {
		phone: '6281234567890',
		type: 'text',
		message: 'Hello from n8n!',
		device_id: 'dev_1',
		reply_to: 'msg_0',
	});
	assert.deepEqual(result[0][0].json, { id: 'msg_123', status: 'queued' });
});

test('LoginWa.execute() sends binary PDF via media_base64 with auto filename and mimetype', async () => {
	const node = new LoginWa();
	const pdfBytes = Buffer.from('%PDF-1.4 sample invoice content', 'utf8');

	const { context, requests } = createMockExecuteContext({
		items: [
			{
				json: {},
				binary: {
					data: {
						data: pdfBytes.toString('base64'),
						fileName: 'invoice-2026.pdf',
						mimeType: 'application/pdf',
					},
				},
			},
		],
		binaryBuffers: { data: pdfBytes },
		params: {
			resource: 'message',
			operation: 'sendMedia',
			phone: '6281234567890',
			mediaType: 'document',
			mediaSource: 'binary',
			binaryPropertyName: 'data',
			caption: 'Your invoice is attached.',
			additionalFields: { device_id: 'dev_pdf' },
		},
		httpResponse: { id: 'msg_pdf_1', status: 'sent' },
	});

	const result = await node.execute.call(context);
	assert.equal(requests.length, 1);
	assert.equal(requests[0].url, 'https://api.loginwa.com/api/v1/messages/send');
	assert.deepEqual(requests[0].body, {
		phone: '6281234567890',
		type: 'document',
		media_base64: pdfBytes.toString('base64'),
		caption: 'Your invoice is attached.',
		filename: 'invoice-2026.pdf',
		mimetype: 'application/pdf',
		device_id: 'dev_pdf',
	});
	assert.equal(Object.prototype.hasOwnProperty.call(requests[0].body, 'media_url'), false);
	assert.deepEqual(result[0][0].json, { id: 'msg_pdf_1', status: 'sent' });
});

test('LoginWa.execute() sends URL media via media_url without media_base64', async () => {
	const node = new LoginWa();
	const { context, requests } = createMockExecuteContext({
		params: {
			resource: 'message',
			operation: 'sendMedia',
			phone: '6281234567890',
			mediaType: 'image',
			mediaSource: 'url',
			mediaUrl: 'https://cdn.example.com/banner.png',
			caption: 'Promo banner',
			additionalFields: {},
		},
		httpResponse: { id: 'msg_img_1' },
	});

	await node.execute.call(context);
	assert.equal(requests.length, 1);
	assert.deepEqual(requests[0].body, {
		phone: '6281234567890',
		type: 'image',
		media_url: 'https://cdn.example.com/banner.png',
		caption: 'Promo banner',
	});
	assert.equal(Object.prototype.hasOwnProperty.call(requests[0].body, 'media_base64'), false);
});

test('LoginWa.execute() starts OTP, checks numbers, and lists groups', async () => {
	const node = new LoginWa();

	// startOtp
	{
		const { context, requests } = createMockExecuteContext({
			params: {
				resource: 'otp',
				operation: 'startOtp',
				phone: '08123456789',
				additionalFields: {
					country_code: 'ID',
					otp_length: 6,
					message_template: 'Code: {{code}}',
					device_id: 'dev_otp',
				},
			},
			httpResponse: { session_id: 'sess_1' },
		});
		const res = await node.execute.call(context);
		assert.equal(requests[0].url, 'https://api.loginwa.com/api/v1/auth/start');
		assert.deepEqual(requests[0].body, {
			phone: '08123456789',
			country_code: 'ID',
			otp_length: 6,
			message_template: 'Code: {{code}}',
			device_id: 'dev_otp',
		});
		assert.deepEqual(res[0][0].json, { session_id: 'sess_1' });
	}

	// checkNumbers
	{
		const { context, requests } = createMockExecuteContext({
			params: {
				resource: 'number',
				operation: 'check',
				phones: '628111111111, 628222222222',
				additionalFields: { device_id: 'dev_chk' },
			},
			httpResponse: { results: [{ phone: '628111111111', exists: true }] },
		});
		const res = await node.execute.call(context);
		assert.equal(requests[0].url, 'https://api.loginwa.com/api/v1/numbers/check');
		assert.deepEqual(requests[0].body, {
			phones: ['628111111111', '628222222222'],
			device_id: 'dev_chk',
		});
		assert.deepEqual(res[0][0].json, { results: [{ phone: '628111111111', exists: true }] });
	}

	// listGroups
	{
		const { context, requests } = createMockExecuteContext({
			credentials: { apiKey: 'test-key', baseUrl: 'https://api.loginwa.com/' },
			params: {
				resource: 'device',
				operation: 'listGroups',
				deviceId: 'dev_42',
			},
			httpResponse: { groups: [{ jid: '120363@g.us', name: 'Ops Alerts' }] },
		});
		const res = await node.execute.call(context);
		assert.equal(requests[0].method, 'GET');
		assert.equal(requests[0].url, 'https://api.loginwa.com/api/v1/devices/dev_42/groups');
		assert.deepEqual(res[0][0].json, { groups: [{ jid: '120363@g.us', name: 'Ops Alerts' }] });
	}
});

test('LoginWa.execute() respects continueOnFail per item', async () => {
	const node = new LoginWa();
	const { context } = createMockExecuteContext({
		items: [{ json: {} }],
		params: {
			resource: 'device',
			operation: 'list',
		},
		continueOnFail: true,
		httpError: new Error('API rate limit exceeded'),
	});

	const res = await node.execute.call(context);
	assert.equal(res[0].length, 1);
	assert.equal(res[0][0].json.error, 'API rate limit exceeded');
});

test('LoginWaTrigger.webhook() verifies valid and invalid HMAC signatures and filters groups', async () => {
	const trigger = new LoginWaTrigger();
	const secret = 'whsec_live_123';
	const body = {
		event: 'message.incoming',
		data: { from: '6281234567890@lid', message: 'Order #42' },
	};
	const rawBody = Buffer.from(JSON.stringify(body), 'utf8');
	const validSig = createHmac('sha256', secret).update(rawBody).digest('hex');

	// Valid HMAC with sha256= prefix
	{
		const { context, responseState } = createMockWebhookContext({
			headers: {
				'x-loginwa-event': 'message.incoming',
				'x-loginwa-signature': `sha256=${validSig}`,
			},
			body,
			rawBody,
			params: {
				events: ['message.incoming'],
				verifySignature: true,
				ignoreGroups: true,
			},
			credentials: { webhookSecret: secret },
		});

		const result = await trigger.webhook.call(context);
		assert.equal(responseState.statusCode, null);
		assert.ok(result.workflowData);
		assert.equal(result.workflowData[0][0].json.event, 'message.incoming');
		assert.deepEqual(result.workflowData[0][0].json.data, body.data);
	}

	// Invalid HMAC -> 401 and no workflowData
	{
		const { context, responseState } = createMockWebhookContext({
			headers: {
				'x-loginwa-event': 'message.incoming',
				'x-loginwa-signature': 'deadbeef'.repeat(8),
			},
			body,
			rawBody,
			params: {
				events: ['message.incoming'],
				verifySignature: true,
				ignoreGroups: true,
			},
			credentials: { webhookSecret: secret },
		});

		const result = await trigger.webhook.call(context);
		assert.equal(responseState.statusCode, 401);
		assert.deepEqual(responseState.jsonPayload, { error: 'Invalid webhook signature' });
		assert.equal(result.noWebhookResponse, true);
		assert.equal(result.workflowData, undefined);
	}

	// Group message ignored when ignoreGroups is true
	{
		const groupBody = {
			event: 'message.incoming',
			data: { from: '120363999999999999@g.us', message: 'Group chatter' },
		};
		const { context } = createMockWebhookContext({
			headers: { 'x-loginwa-event': 'message.incoming' },
			body: groupBody,
			params: {
				events: ['message.incoming'],
				verifySignature: false,
				ignoreGroups: true,
			},
		});

		const result = await trigger.webhook.call(context);
		assert.equal(result.workflowData, undefined);
		assert.deepEqual(result.webhookResponse, { ok: true, ignored: true });
	}
});
