export const PLAN_MBPS_REGEX = /^\d{1,5}(?:\.\d{1,2})?$/
export const WAN_IFACE_REGEX = /^[a-zA-Z0-9_.-]{1,15}$/
export const LAN_URL_REGEX =
  /^https?:\/\/((?:[a-zA-Z0-9-]+\.)*[a-zA-Z0-9-]+|(?:\d{1,3}\.){3}\d{1,3})(?::(\d{1,5}))?(?:\/[^\s]*)?$/i

export interface ValidationResult<T> {
  valid: boolean
  value: T | null
  error: string | null
}

function isValidIpv4Host(host: string): boolean {
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(host)) return true
  const parts = host.split('.').map(Number)
  return parts.length === 4 && parts.every((p) => Number.isInteger(p) && p >= 0 && p <= 255)
}

export function validatePlanMbpsInput(raw: string): ValidationResult<number> {
  const trimmed = raw.trim()
  if (trimmed === '') {
    return { valid: false, value: null, error: 'Enter your ISP speed (5–10000 Mbps).' }
  }
  if (!PLAN_MBPS_REGEX.test(trimmed)) {
    return {
      valid: false,
      value: null,
      error: 'Use digits only (up to 2 decimals, e.g. 150 or 150.5).',
    }
  }
  const num = Number(trimmed)
  if (!Number.isFinite(num) || num < 5 || num > 10000) {
    return { valid: false, value: null, error: 'Speed must be between 5 and 10000 Mbps.' }
  }
  return { valid: true, value: num, error: null }
}

export function validateLanTargetUrl(raw: string): ValidationResult<string> {
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (trimmed === '') {
    return { valid: false, value: null, error: 'Enter a router URL (e.g. http://192.168.1.1).' }
  }
  const match = LAN_URL_REGEX.exec(trimmed)
  if (!match) {
    return {
      valid: false,
      value: null,
      error: 'Must start with http:// or https:// followed by a valid IP or hostname.',
    }
  }
  const host = match[1]
  if (!isValidIpv4Host(host)) {
    return { valid: false, value: null, error: 'IPv4 octets must each be between 0 and 255.' }
  }
  if (match[2] !== undefined) {
    const port = Number(match[2])
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return { valid: false, value: null, error: 'Port must be between 1 and 65535.' }
    }
  }
  return { valid: true, value: trimmed, error: null }
}

export function validateWanInterface(raw: string): ValidationResult<string> {
  const trimmed = raw.trim()
  if (trimmed === '') {
    return { valid: false, value: null, error: 'Enter interface name (e.g. wan or eth0.2).' }
  }
  if (!WAN_IFACE_REGEX.test(trimmed)) {
    return {
      valid: false,
      value: null,
      error: '1–15 chars: letters, numbers, _, ., or - only.',
    }
  }
  return { valid: true, value: trimmed, error: null }
}
