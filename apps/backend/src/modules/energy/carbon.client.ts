import axios from 'axios';
import { IntegrationError } from '../../shared/errors/IntegrationError.js';
import { mapGenerationResponse } from './carbon.mapper.js';
import { CARBON_TIMEOUT_MS } from './energy.constants.js';
import type { Slot } from './energy.types.js';

export interface HttpGet {
  get(url: string): Promise<{ data: unknown }>;
}

const ATTEMPTS = 2;
const RETRY_DELAY_MS = 500;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class CarbonClient {
  constructor(
    baseUrl: string,
    private readonly http: HttpGet = axios.create({ baseURL: baseUrl, timeout: CARBON_TIMEOUT_MS }),
    private readonly retryDelayMs = RETRY_DELAY_MS,
  ) {}

  async fetchGeneration(from: Date, to: Date): Promise<Slot[]> {
    const data = await this.get(`/generation/${formatTime(from)}/${formatTime(to)}`);
    return mapGenerationResponse(data);
  }

  // One more try after a short pause: a failed request is often a passing hiccup of the provider.
  // A response that arrived but is damaged is not asked for again.
  private async get(url: string): Promise<unknown> {
    for (let attempt = 1; ; attempt++) {
      try {
        return (await this.http.get(url)).data;
      } catch (error) {
        if (attempt >= ATTEMPTS || !worthRepeating(error)) {
          throw new IntegrationError('Carbon Intensity API request failed', { cause: error });
        }
        await wait(this.retryDelayMs);
      }
    }
  }
}

// A request that did not get through (network, timeout) or met a failing server may work the next
// time. One the provider refused as wrong (4xx) will be refused again.
function worthRepeating(error: unknown): boolean {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  return status === undefined || status >= 500;
}

function formatTime(instant: Date): string {
  return `${instant.toISOString().slice(0, 16)}Z`;
}
