import type { ChargersRepository } from './chargers.repository.js';
import type { ChargerDto } from './chargers.types.js';

export class ChargersService {
  constructor(private readonly repository: ChargersRepository) {}

  list(): Promise<ChargerDto[]> {
    return this.repository.findAll();
  }
}
