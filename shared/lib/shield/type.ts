export type ShieldEnvConfig = {
  subscriptionApiUrl: string;
  claimsApiUrl: string;
  shieldApiUrl: string;
  gatewayUrl: string;
};

export type ShieldSubscriptionError = {
  message: string;
  code?: string;
};
