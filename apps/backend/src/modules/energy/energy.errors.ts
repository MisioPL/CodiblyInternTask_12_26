import { DomainError } from '../../shared/errors/DomainError.js';

export function notEnoughForecastData(
  message = 'Not enough forecast data to find a charging window of the requested length',
): DomainError {
  return new DomainError('NOT_ENOUGH_DATA', message);
}
