// Keep this endpoint free of provider credentials. Use a WSS URL for production.
const ASR_CONFIG = {
  // Set these values to the deployed gateway before enabling live ASR.
  devtoolsGatewayUrl: 'ws://127.0.0.1:8787/asr',
  deviceGatewayUrl: 'wss://YOUR_GATEWAY_HOST/asr',
  gatewayToken: 'SET_ASR_GATEWAY_TOKEN',
  demoMode: false,
};

module.exports = ASR_CONFIG;
