export function allowedFrontendOrigins(nodeEnv: string, frontendUrl: string): string | string[] {
  if (nodeEnv !== "development") {
    return frontendUrl;
  }

  return [...new Set([frontendUrl, "http://localhost:5173", "http://localhost:5174"])];
}