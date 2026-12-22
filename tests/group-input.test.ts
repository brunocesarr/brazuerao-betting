import { createGroupBodySchema, updateGroupBodySchema } from '@/lib/group-input'
import { describe, expect, it } from 'vitest'

const future = () => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
const base = () => ({
  name: 'Bolão da firma',
  isPrivate: true,
  allowPublicViewing: false,
  deadlineAt: future(),
})

describe('createGroupBodySchema', () => {
  it('accepts a valid body and normalizes it', () => {
    const parsed = createGroupBodySchema.parse({
      ...base(),
      name: '  Bolão  ',
      challenge: null,
    })
    expect(parsed.name).toBe('Bolão')
    expect(parsed.challenge).toBeNull()
    expect(parsed.rules).toEqual([])
    expect(parsed.deadlineAt).toBeInstanceOf(Date)
  })

  it.each([
    ['short name', { name: 'ab' }],
    ['huge name', { name: 'x'.repeat(101) }],
    ['string boolean', { isPrivate: 'false' }],
    ['past deadline', { deadlineAt: '2020-01-01T00:00:00Z' }],
    ['invalid deadline', { deadlineAt: 'lixo' }],
    ['rules as string', { rules: 'abc' }],
    ['huge challenge', { challenge: 'x'.repeat(501) }],
  ])('rejects %s', (_label, patch) => {
    expect(
      createGroupBodySchema.safeParse({ ...base(), ...patch }).success
    ).toBe(false)
  })

  it.each([null, true, {}])('rejects deadline %s', (deadlineAt) => {
    expect(
      createGroupBodySchema.safeParse({ ...base(), deadlineAt }).success
    ).toBe(false)
    expect(
      updateGroupBodySchema.safeParse({ ...base(), deadlineAt }).success
    ).toBe(false)
  })

  it('rejects a missing deadline', () => {
    const { deadlineAt: _omit, ...body } = base()
    expect(createGroupBodySchema.safeParse(body).success).toBe(false)
  })
})

describe('updateGroupBodySchema', () => {
  it('accepts a past deadline (the server decides whether it may change)', () => {
    expect(
      updateGroupBodySchema.safeParse({
        ...base(),
        deadlineAt: '2020-01-01T00:00:00Z',
      }).success
    ).toBe(true)
  })
})
