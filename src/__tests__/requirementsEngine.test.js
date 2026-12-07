import { describe, expect, it } from 'vitest'
import { computeProgress } from '../lib/requirementsEngine.js'

describe('degree requirement course identity', () => {
  it('counts section-form duplicates only once in the PAC', () => {
    const duplicateOffering = [
      { courseCode: 'DPI-681-M', credits: 2 },
      { courseCode: 'DPI-681-M-001', credits: 2 },
      { courseCode: 'DPI-681-M-A', credits: 2 },
    ]

    const progress = computeProgress('MPA_2YR', duplicateOffering, [], {
      preferredPacArea: 'DPI',
    })
    const pac = progress.categories.find((category) => category.id === 'pac')

    expect(pac.matchedCredits).toBe(2)
    expect(pac.appliedCredits).toBe(2)
    expect(pac.selectedCourses).toHaveLength(1)
    expect(pac.selectedCourses[0]._courseCode).toBe('DPI-681-M')
  })

  it('lets the completed record replace a planned copy of the same base course', () => {
    const progress = computeProgress(
      'MPA_2YR',
      [{ courseCode: 'DPI-681-M-001', credits: 2 }],
      [{ courseCode: 'DPI-681-M', credits: 2 }],
      { preferredPacArea: 'DPI' },
    )
    const pac = progress.categories.find((category) => category.id === 'pac')

    expect(progress.totalScheduledCredits).toBe(2)
    expect(pac.selectedCourses).toHaveLength(1)
    expect(pac.selectedCourses[0]._isCompleted).toBe(true)
  })

  it('globally reallocates courses when a new course can complete more degree requirements', () => {
    const courses = [
      { courseCode: 'DPI-610', credits: 4 },
      { courseCode: 'DPI-999', credits: 4 },
      { courseCode: 'API-318', credits: 4 },
    ]

    const progress = computeProgress('MPA_2YR', courses, [], {
      preferredPacArea: 'DPI',
    })
    const economics = progress.categories.find((category) => category.id === 'dist_econquant')
    const pac = progress.categories.find((category) => category.id === 'pac')

    expect(economics.selectedCourses).toEqual([expect.objectContaining({ _courseCode: 'API-318' })])
    expect(pac.appliedCredits).toBe(8)
    expect(pac.selectedCourses.map((course) => course._courseCode)).toEqual(['DPI-610', 'DPI-999'])
  })

  it('applies MPA distribution and PAC credits before filling the 44 remaining electives', () => {
    const required = ['API-318', 'MLD-201', 'DPI-202', 'DPI-900', 'DPI-901']
    const courses = [...required, ...Array.from({ length: 11 }, (_, i) => `GEN-${i}`)].map(
      (courseCode) => ({ courseCode, credits: 4 }),
    )
    for (const [courseCount, electiveCredits] of [
      [11, 24],
      [16, 44],
    ]) {
      const { categories } = computeProgress('MPA_2YR', courses.slice(0, courseCount), [], {
        preferredPacArea: 'DPI',
      })
      const electives = categories.find((category) => category.id === 'electives')
      expect(electives.appliedCredits).toBe(electiveCredits)
      expect(
        electives.selectedCourses.every((course) => !required.includes(course._courseCode)),
      ).toBe(true)
      expect(categories.reduce((sum, category) => sum + category.appliedCredits, 0)).toBe(
        courseCount * 4,
      )
    }
  })

  it('can use an MPP core course as a free MPA elective once specific requirements are full', () => {
    const { categories } = computeProgress(
      'MPA_2YR',
      [
        { courseCode: 'IGA-298', credits: 4 },
        { courseCode: 'DPI-911', credits: 4 },
        { courseCode: 'DPI-912', credits: 4 },
        { courseCode: 'DPI-202', credits: 4, enrichment: { is_core: true } },
      ],
      [],
      { preferredPacArea: 'DPI' },
    )
    expect(
      categories
        .find((category) => category.id === 'electives')
        .selectedCourses.map((c) => c._courseCode),
    ).toEqual(['DPI-202'])
  })

  it('leaves only the unused portion of an oversized distribution course for electives', () => {
    const { categories } = computeProgress('MPA_2YR', [{ courseCode: 'MLD-215', credits: 6 }])
    expect(categories.find((category) => category.id === 'dist_mld').appliedCredits).toBe(4)
    expect(categories.find((category) => category.id === 'electives').appliedCredits).toBe(2)
  })

  it('excludes DRP courses while SAT and II still fulfill degree credits', () => {
    const completed = [
      { courseCode: 'DPI-555', credits: 4, grade: 'DRP' },
      { courseCode: 'RAR-551', credits: 2, grade: 'SAT' },
      { courseCode: 'HBSMBA-6334', credits: 4, grade: 'II' },
      { courseCode: 'IGA-999', credits: 0, grade: 'A' },
    ]

    const progress = computeProgress('MPA_2YR', [], completed, {
      preferredPacArea: 'DPI',
    })
    const electives = progress.categories.find((category) => category.id === 'electives')

    expect(progress.totalScheduledCredits).toBe(6)
    expect(progress.overallAppliedCredits).toBe(6)
    expect(electives.appliedCredits).toBe(6)
  })
})
