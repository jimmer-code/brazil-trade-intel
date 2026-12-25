import type {
  IExecuteFunctions,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
} from 'n8n-workflow';

export class BrazilTradeIntel implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Brazil Trade Intel',
    name: 'brazilTradeIntel',
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["operation"] + " (" + $parameter["destinationUf"] + ")"}}',
    description: 'Calculate 2026 Brazil Lei 15.502/2026 landed cost, 27-UF ICMS/DIFAL, BCB PTAX FX, and marketplace price-cliff warnings.',
    defaults: {
      name: 'Brazil Trade Intel',
    },
    inputs: ['main'],
    outputs: ['main'],
    credentials: [
      {
        name: 'brazilTradeIntelApi',
        required: true,
      },
    ],
    properties: [
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        options: [
          {
            name: 'Calculate Landed Cost',
            value: 'landedCost',
            description: 'Core 2026 tax & marketplace fee cliff calculation (1 credit)',
            action: 'Calculate Brazil landed cost',
          },
          {
            name: 'Full Trade Intel (CEP / NCM / ANVISA)',
            value: 'fullIntel',
            description: 'Adds optional CEP-to-UF routing, Comex Stat NCM trend, and ANVISA check (1-4 credits)',
            action: 'Fetch full Brazil trade intel',
          },
        ],
        default: 'landedCost',
      },
      {
        displayName: 'FOB Value (USD)',
        name: 'fobUsd',
        type: 'number',
        typeOptions: { minValue: 0.01, numberPrecision: 2 },
        default: 25,
        required: true,
      },
      {
        displayName: 'Freight (USD)',
        name: 'freightUsd',
        type: 'number',
        typeOptions: { minValue: 0, numberPrecision: 2 },
        default: 5,
      },
      {
        displayName: 'Destination UF',
        name: 'destinationUf',
        type: 'options',
        default: 'SP',
        options: [
          'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
          'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
          'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
        ].map(uf => ({ name: uf, value: uf })),
      },
      {
        displayName: 'Tax Regime',
        name: 'regime',
        type: 'options',
        default: 'compare',
        options: [
          { name: 'Compare RTS vs Formal', value: 'compare' },
          { name: 'Remessa Conforme (RTS)', value: 'remessa_conforme' },
          { name: 'Formal Import', value: 'formal_import' },
        ],
      },
      {
        displayName: 'Marketplace Channel',
        name: 'channel',
        type: 'options',
        default: 'shopee_br',
        options: [
          { name: 'Shopee Brasil', value: 'shopee_br' },
          { name: 'Mercado Livre Brasil', value: 'mercadolivre' },
          { name: 'TikTok Shop Brasil', value: 'tiktok_shop_br' },
          { name: 'Amazon Brasil', value: 'amazon_br' },
        ],
      },
      {
        displayName: 'Retail Price (BRL)',
        name: 'retailPriceBrl',
        type: 'number',
        typeOptions: { minValue: 0, numberPrecision: 2 },
        default: 85,
      },
      {
        displayName: 'CEP (8 digits)',
        name: 'cep',
        type: 'string',
        default: '',
        displayOptions: { show: { operation: ['fullIntel'] } },
      },
      {
        displayName: 'NCM Chapter (4 digits)',
        name: 'ncmChapter',
        type: 'string',
        default: '',
        displayOptions: { show: { operation: ['fullIntel'] } },
      },
      {
        displayName: 'Product Keyword (ANVISA Cosmetics)',
        name: 'productKeyword',
        type: 'string',
        default: '',
        displayOptions: { show: { operation: ['fullIntel'] } },
      },
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const returnData: INodeExecutionData[] = [];
    const credentials = await this.getCredentials('brazilTradeIntelApi');
    const baseUrl = String(credentials.baseUrl || 'https://br.acity.me').replace(/\/+$/, '');

    for (let i = 0; i < items.length; i++) {
      const operation = this.getNodeParameter('operation', i) as string;
      const body: Record<string, unknown> = {
        fobUsd: this.getNodeParameter('fobUsd', i) as number,
        freightUsd: this.getNodeParameter('freightUsd', i) as number,
        destinationUf: this.getNodeParameter('destinationUf', i) as string,
        regime: this.getNodeParameter('regime', i) as string,
        channel: this.getNodeParameter('channel', i) as string,
      };
      const retailPriceBrl = this.getNodeParameter('retailPriceBrl', i) as number;
      if (retailPriceBrl > 0) body.retailPriceBrl = retailPriceBrl;

      if (operation === 'fullIntel') {
        const cep = String(this.getNodeParameter('cep', i) || '').trim();
        const ncmChapter = String(this.getNodeParameter('ncmChapter', i) || '').trim();
        const productKeyword = String(this.getNodeParameter('productKeyword', i) || '').trim();
        if (cep) body.cep = cep;
        if (ncmChapter) body.ncmChapter = ncmChapter;
        if (productKeyword) body.productKeyword = productKeyword;
      }

      const response = await this.helpers.httpRequestWithAuthentication.call(
        this,
        'brazilTradeIntelApi',
        {
          method: 'POST',
          url: `${baseUrl}/v1/landed-cost`,
          body,
          json: true,
        },
      );

      returnData.push({ json: response as INodeExecutionData['json'] });
    }

    return [returnData];
  }
}
