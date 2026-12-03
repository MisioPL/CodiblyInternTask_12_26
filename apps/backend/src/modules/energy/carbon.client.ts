import axios from 'axios';
import { IntegrationError } from '../../shared/errors/IntegrationError.js';
import { mapGenerationResponse } from './carbon.mapper.js';
import { CARBON_TIMEOUT_MS } from './energy.constants.js';
import type { Slot } from './energy.types.js';

export interface HttpGet {
  get(url: string): Promise<{ data: unknown }>;
}

export class CarbonClient {
  constructor(
    baseUrl: string,
    private readonly http: HttpGet = axios.create({ baseURL: baseUrl, timeout: CARBON_TIMEOUT_MS }),
  ) {}

  async fetchGeneration(from: Date, to: Date): Promise<Slot[]> {
    let data: unknown;
    try {
      const response = await this.http.get(`/generation/${formatTime(from)}/${formatTime(to)}`);
      data = response.data;
    } catch (error) {
      throw new IntegrationError('Carbon Intensity API request failed', { cause: error });
    }
    return mapGenerationResponse(data);
  }
}

function formatTime(instant: Date): string {
  return `${instant.toISOString().slice(0, 16)}Z`;
}
