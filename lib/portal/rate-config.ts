import { EXAMPLE_RATE_CONFIG, parseAdminRateConfig, type AdminRateConfig } from "@/lib/portal/rate-calculator"

export type LoadedRateConfig = {
  config: AdminRateConfig
  source: "env" | "example"
  invalid: boolean
}

/**
 * Reads ADMIN_RATE_CONFIG_JSON on the server only. Call this after requireAdmin().
 * Never import this module from a Client Component.
 */
export function loadAdminRateConfig(raw = process.env.ADMIN_RATE_CONFIG_JSON): LoadedRateConfig {
  const value = raw?.trim() || ""
  if (!value) return { config: EXAMPLE_RATE_CONFIG, source: "example", invalid: false }
  const parsed = parseAdminRateConfig(value)
  if (!parsed.ok) return { config: EXAMPLE_RATE_CONFIG, source: "example", invalid: true }
  return { config: parsed.config, source: "env", invalid: false }
}
