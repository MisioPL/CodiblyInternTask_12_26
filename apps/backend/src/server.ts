import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { CarbonClient } from './modules/energy/carbon.client.js';
import { EnergyService } from './modules/energy/energy.service.js';

const config = loadConfig();
const energyService = new EnergyService(new CarbonClient(config.CARBON_API_BASE_URL));
const app = createApp(config, { energyService });

app.listen(config.PORT, () => {
  console.log(`Backend listening on port ${config.PORT}`);
});
