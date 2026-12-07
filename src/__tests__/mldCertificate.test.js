import { describe, expect, it } from 'vitest'
import {
  computeMldCertificateProgress,
  getMldCertificateEligibility,
} from '../lib/mldCertificate.js'

describe('MLD Certificate progress', () => {
  it('counts current eligible HKS electives using their actual credits', () => {
    const progress = computeMldCertificateProgress(
      [{ courseCode: 'BGP-235-M', credits: 2 }],
      [
        { courseCode: 'MLD-201-A', credits: 4, grade: 'A' },
        { courseCode: 'DEV-210', credits: 4, grade: 'B+' },
      ],
      'MPA_2YR',
    )

    expect(progress).toMatchObject({
      completedCredits: 8,
      plannedCredits: 2,
      totalCredits: 10,
      remainingCredits: 2,
    })
  })

  it('projects missing grades from a summer plan and keeps failed courses out of both totals', () => {
    const progress = computeMldCertificateProgress(
      [
        { courseCode: 'MLD-201-B', credits: 4 },
        { courseCode: 'API-222', grade: 'B', credits: 4 },
      ],
      [
        { courseCode: 'MLD-381', credits: 4, grade: 'A-' },
        { courseCode: 'MLD-215', credits: 4, grade: '' },
        { courseCode: 'DPI-202', credits: 4 },
        { courseCode: 'MLD-201', credits: 4, grade: ' ' },
      ],
      'MPA_2YR',
    )
    expect(progress).toMatchObject({
      completedCredits: 4,
      awaitingGradeCredits: 12,
      plannedCredits: 0,
      totalCredits: 16,
    })
    expect(progress.ineligible.map((item) => item.code)).toEqual(['API-222'])
  })

  it.each([
    ['Fall 2026', 'Pass', 4],
    ['2027 Spring', 'P', 4],
    ['Fall 2026', 'Low Pass', 0],
    ['Spring 2026', 'Pass', 0],
    ['', 'Pass', 0],
  ])('checks Exercising Leadership pilot grade %s / %s', (term, grade, credits) => {
    const progress = computeMldCertificateProgress(
      [],
      [
        { courseCode: 'MLD-201', credits: 4 },
        { courseCode: 'MLD-201B', credits: 4, grade, term },
        { courseCode: 'DPI-202', credits: 4, grade: 'Pass', term },
      ],
    )
    expect(progress.completedCredits).toBe(credits)
    expect(progress.totalCredits).toBe(credits)
  })

  it('excludes required courses and applies the MPA/ID exception for MLD-102', () => {
    expect(
      getMldCertificateEligibility({ courseCode: 'MLD-220-M', credits: 2 }, 'MPP_Y1'),
    ).toBeNull()
    expect(getMldCertificateEligibility({ courseCode: 'MLD-102', credits: 4 }, 'MPA_ID')).toBeNull()
    expect(
      getMldCertificateEligibility({ courseCode: 'MLD-102', credits: 4 }, 'MPA_2YR'),
    ).toMatchObject({ credits: 4 })
  })

  it('does not double-count a course appearing as both planned and completed', () => {
    const progress = computeMldCertificateProgress(
      [{ courseCode: 'MLD-502', credits: 4 }],
      [{ courseCode: 'MLD-502', credits: 4, grade: 'A-' }],
      'MPA_2YR',
    )

    expect(progress.completedCredits).toBe(4)
    expect(progress.plannedCredits).toBe(0)
  })

  it('enforces B+ per completed course while preserving legitimate certificate overfill', () => {
    const progress = computeMldCertificateProgress(
      [],
      [
        { courseCode: 'API-222', credits: 4, grade: 'B' },
        { courseCode: 'MLD-201', credits: 4, grade: 'A-' },
        { courseCode: 'MLD-515-M', credits: 2, grade: 'A-' },
        { courseCode: 'DPI-678-M', credits: 2, grade: 'A' },
        { courseCode: 'MLD-215', credits: 4, grade: 'A' },
        { courseCode: 'API-318', credits: 4, grade: 'A-' },
        { courseCode: 'MLD-280', credits: 4, grade: 'A-' },
      ],
      'MPA_2YR',
    )

    expect(progress.completedCredits).toBe(20)
    expect(progress.totalCredits).toBe(20)
    expect(progress.remainingCredits).toBe(0)
    expect(progress.ineligible).toHaveLength(1)
    expect(progress.ineligible[0]).toMatchObject({ displayCode: 'API-222', grade: 'B' })
  })
})
