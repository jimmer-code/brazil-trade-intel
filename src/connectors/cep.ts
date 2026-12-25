// Zero-PII Brazilian CEP -> UF routing connector.
// Primary: BrasilAPI v2 (includes coordinates & IBGE municipality code).
// Fallback: ViaCEP when BrasilAPI fails or cannot resolve the CEP.
import { isBrazilUfCode, normalizeCep } from '../tax-engine.ts';
import type { CepRoutingResult } from '../types.ts';
import type { HttpClient } from './http.ts';

export const BRASILAPI_CEP_URL = 'https://brasilapi.com.br/api/cep/v2';
export const VIACEP_URL = 'https://viacep.com.br/ws';

const CEP_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface BrasilApiPayload {
  state?: unknown;
  city?: unknown;
  type?: unknown;
  name?: unknown;
  ibge?: { city?: unknown } | null;
  location?: { coordinates?: { latitude?: unknown; longitude?: unknown } | null } | null;
}

interface ViaCepPayload {
  erro?: unknown;
  uf?: unknown;
  localidade?: unknown;
  ibge?: unknown;
}

function asTrimmed(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asCoordinate(value: unknown, min: number, max: number): number | null {
  const num = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

function parseBrasilApi(cep: string, data: BrasilApiPayload | null, fromCache: boolean): CepRoutingResult | null {
  if (!data || typeof data !== 'object') return null;
  if (typeof data.type === 'string' && typeof data.name === 'string') return null;
  const uf = asTrimmed(data.state)?.toUpperCase();
  const municipality = asTrimmed(data.city);
  if (!uf || !municipality || !isBrazilUfCode(uf)) return null;
  const ibgeCity = asTrimmed(data.ibge?.city);
  const coords = data.location?.coordinates;
  return {
    cep,
    uf,
    municipality,
    ibgeCode: ibgeCity && /^\d{7}$/.test(ibgeCity) ? ibgeCity : null,
    lat: asCoordinate(coords?.latitude, -90, 90),
    lng: asCoordinate(coords?.longitude, -180, 180),
    provider: 'brasilapi',
    fromCache,
  };
}

function parseViaCep(cep: string, data: ViaCepPayload | null, fromCache: boolean): CepRoutingResult | null {
  if (!data || typeof data !== 'object') return null;
  if (data.erro === true || data.erro === 'true') return null;
  const uf = asTrimmed(data.uf)?.toUpperCase();
  const municipality = asTrimmed(data.localidade);
  if (!uf || !municipality || !isBrazilUfCode(uf)) return null;
  const ibge = asTrimmed(data.ibge);
  return {
    cep,
    uf,
    municipality,
    ibgeCode: ibge && /^\d{7}$/.test(ibge) ? ibge : null,
    lat: null,
    lng: null,
    provider: 'viacep',
    fromCache,
  };
}

export async function lookupCepRouting(http: HttpClient, rawCep: string): Promise<CepRoutingResult | null> {
  const cep = normalizeCep(rawCep);
  if (!cep) return null;

  try {
    const primary = await http.getJson<BrasilApiPayload>(`${BRASILAPI_CEP_URL}/${cep}`, {
      timeoutMs: 12_000,
      maxRetries: 1,
      cacheTtlMs: CEP_CACHE_TTL_MS,
      headers: { accept: 'application/json' },
    });
    if (primary.ok) {
      const parsed = parseBrasilApi(cep, primary.data, primary.fromCache);
      if (parsed) return parsed;
    }
  } catch {
    // Fall through to ViaCEP.
  }

  try {
    const fallback = await http.getJson<ViaCepPayload>(`${VIACEP_URL}/${cep}/json/`, {
      timeoutMs: 12_000,
      maxRetries: 1,
      cacheTtlMs: CEP_CACHE_TTL_MS,
      headers: { accept: 'application/json' },
    });
    if (fallback.ok) {
      return parseViaCep(cep, fallback.data, fallback.fromCache);
    }
  } catch {
    return null;
  }

  return null;
}
