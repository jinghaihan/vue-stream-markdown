import { describe, expect, it } from 'vitest'
import { completeTaskList } from '../../../packages/markmend/core/src/completion/task-list'
import { getTestCasesByCategories } from './test-cases'

describe('completeTaskList', () => {
  for (const testCase of getTestCasesByCategories(['task-list'])) {
    it(testCase.description, () => {
      expect(completeTaskList(testCase.input)).toBe(testCase.expected)
    })
  }

  it.each(['-', '*', '+', '1.', '1)', '01.'])('hides an empty nested %s until its text arrives', (marker) => {
    for (const quote of ['', '> ', '> > ']) {
      const parent = `${quote}1. Parent`
      const partial = `${parent}\n${quote}   ${marker}`
      expect(completeTaskList(partial)).toBe(parent)
      expect(completeTaskList(`${partial} `)).toBe(parent)
      expect(completeTaskList(`${partial} Child`)).toBe(`${partial} Child`)
    }
  })

  it.each([
    '- Parent\n*',
    '  * First\n  *',
    '- Parent\n  2.',
    '- Parent\n  1.5',
    '- Parent\n  ***',
    '> - Parent\n  +',
    '```md\n- Parent\n  *',
  ])('keeps siblings and non-list content intact: %s', (input) => {
    expect(completeTaskList(input)).toBe(input)
  })
})
