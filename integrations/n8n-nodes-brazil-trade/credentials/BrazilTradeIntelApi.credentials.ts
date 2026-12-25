import type {
  IAuthenticateGeneric,
  ICredentialTestRequest,
  ICredentialType,
  INodeProperties,
} from 'n8n-workflow';

export class BrazilTradeIntelApi implements ICredentialType {
  name = 'brazilTradeIntelApi';
  displayName = 'Brazil Trade Intel API';
  documentationUrl = 'https://br.acity.me/openapi.json';

  properties: INodeProperties[] = [
    {
      displayName: 'Base URL',
      name: 'baseUrl',
      type: 'string',
      default: 'https://br.acity.me',
      required: true,
      description: 'Base URL of your Brazil Trade Intel instance.',
    },
    {
      displayName: 'API Key',
      name: 'apiKey',
      type: 'string',
      typeOptions: { password: true },
      default: '',
      required: true,
      description: 'Your bti_live_ API key (stored strictly as a SHA-256 hash on the server).',
    },
  ];

  authenticate: IAuthenticateGeneric = {
    type: 'generic',
    properties: {
      headers: {
        'x-api-key': '={{$credentials.apiKey}}',
      },
    },
  };

  test: ICredentialTestRequest = {
    request: {
      baseURL: '={{$credentials.baseUrl}}',
      url: '/v1/healthz',
      method: 'GET',
    },
  };
}
