import type { PrismaClient } from '../../db/client.js';
import type { ChargerDto } from './chargers.types.js';

export interface ChargersRepository {
  findAll(): Promise<ChargerDto[]>;
}

export class PrismaChargersRepository implements ChargersRepository {
  constructor(private readonly prisma: PrismaClient) {}

  findAll(): Promise<ChargerDto[]> {
    return this.prisma.charger.findMany({
      select: { id: true, code: true, name: true, location: true, city: true },
      orderBy: { code: 'asc' },
    });
  }
}
