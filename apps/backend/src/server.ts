import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { CarbonClient } from './modules/energy/carbon.client.js';
import { EnergyService, type Forecast } from './modules/energy/energy.service.js';
import { WindowsService } from './modules/windows/windows.service.js';
import { MemoryCacheStore } from './shared/cache/CacheStore.js';
import { SingleFlightCache } from './shared/cache/SingleFlightCache.js';

const config = loadConfig();
const forecastCache = new SingleFlightCache<Forecast>(new MemoryCacheStore());
const energyService = new EnergyService(
  new CarbonClient(config.CARBON_API_BASE_URL),
  () => new Date(),
  forecastCache,
);
const windowsService = new WindowsService(energyService);
const app = createApp(config, { energyService, windowsService });

app.listen(config.PORT, () => {
  console.log(`Backend listening on port ${config.PORT}`);
});
