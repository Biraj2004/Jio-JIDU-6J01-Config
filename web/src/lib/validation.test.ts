import assert from 'node:assert/strict'
import test from 'node:test'
import {
  validateLanTargetUrl,
  validatePlanMbpsInput,
  validateWanInterface,
} from './validation.ts'

test('validatePlanMbpsInput allows clearing to empty string without trapping cursor', () => {
  const empty = validatePlanMbpsInput('')
  assert.equal(empty.valid, false)
  assert.equal(empty.value, null)
  assert.ok(empty.error)

  const spaces = validatePlanMbpsInput('   ')
  assert.equal(spaces.valid, false)
})

test('validatePlanMbpsInput validates numeric bounds and decimals via regex', () => {
  assert.deepEqual(validatePlanMbpsInput('150'), { valid: true, value: 150, error: null })
  assert.deepEqual(validatePlanMbpsInput('150.25'), { valid: true, value: 150.25, error: null })
  assert.deepEqual(validatePlanMbpsInput('5'), { valid: true, value: 5, error: null })
  assert.deepEqual(validatePlanMbpsInput('10000'), { valid: true, value: 10000, error: null })

  assert.equal(validatePlanMbpsInput('4').valid, false)
  assert.equal(validatePlanMbpsInput('10001').valid, false)
  assert.equal(validatePlanMbpsInput('-50').valid, false)
  assert.equal(validatePlanMbpsInput('150abc').valid, false)
  assert.equal(validatePlanMbpsInput('150.123').valid, false)
})

test('validateLanTargetUrl validates http/https gateways, IPv4 octets, hostnames, and ports', () => {
  assert.equal(validateLanTargetUrl('http://192.168.1.1').valid, true)
  assert.equal(validateLanTargetUrl('https://192.168.1.1:8443/').value, 'https://192.168.1.1:8443')
  assert.equal(validateLanTargetUrl('http://openwrt.lan').valid, true)

  assert.equal(validateLanTargetUrl('').valid, false)
  assert.equal(validateLanTargetUrl('192.168.1.1').valid, false)
  assert.equal(validateLanTargetUrl('ftp://192.168.1.1').valid, false)
  assert.equal(validateLanTargetUrl('javascript:alert(1)').valid, false)
  assert.equal(validateLanTargetUrl('http://999.168.1.1').valid, false)
  assert.equal(validateLanTargetUrl('http://192.168.1.1:70000').valid, false)
})

test('validateWanInterface enforces Linux IFNAMSIZ regex rules', () => {
  assert.equal(validateWanInterface('wan').valid, true)
  assert.equal(validateWanInterface('eth0.2').valid, true)
  assert.equal(validateWanInterface('pppoe-wan').valid, true)

  assert.equal(validateWanInterface('').valid, false)
  assert.equal(validateWanInterface('wan with space').valid, false)
  assert.equal(validateWanInterface('wan;rm -rf').valid, false)
  assert.equal(validateWanInterface('interface_name_too_long').valid, false)
})
