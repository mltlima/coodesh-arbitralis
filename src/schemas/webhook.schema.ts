export interface WebhookPayload {
  from: string;
  to: string;
  body: string;
  timestamp?: string;
  messageId?: string;
}

export interface WebhookResponse {
  status: 'received';
  id: string;
}

export const webhookSchema = {
  body: {
    type: 'object',
    required: ['from', 'to', 'body'],
    properties: {
      from: {
        type: 'string',
        minLength: 1,
      },
      to: {
        type: 'string',
        minLength: 1,
      },
      body: {
        type: 'string',
        minLength: 1,
        maxLength: 4096,
      },
      timestamp: {
        type: 'string',
        format: 'date-time', // validates ISO 8601 strings
      },
      messageId: {
        type: 'string',
        minLength: 1,
      },
    },
    additionalProperties: false, // ensures strict payload validation
  },
  response: {
    200: {
      type: 'object',
      properties: {
        status: { type: 'string', const: 'received' },
        id: { type: 'string' },
      },
      required: ['status', 'id'],
    },
  },
};
