import {
  DAY_INDEX,
  courseHasSchedule,
  getCourseMeetings,
  parseTimeParts,
} from './scheduleCourseNormalization.js'
import { escapeIcsText } from './calendarText.js'

export function getMeetingGroups(course) {
  const groups = new Map()
  getCourseMeetings(course).forEach((meeting) => {
    const key = `${meeting.start}|${meeting.end}|${meeting.location || ''}`
    const existing = groups.get(key) || {
      days: [],
      start: meeting.start,
      end: meeting.end,
      location: meeting.location || '',
    }
    if (!existing.days.includes(meeting.day)) existing.days.push(meeting.day)
    groups.set(key, existing)
  })
  return [...groups.values()].map((group) => ({
    ...group,
    days: group.days.sort((left, right) => DAY_INDEX[left] - DAY_INDEX[right]),
  }))
}

export function buildIcs(courses, firstDay, lastDay) {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//HKS Course Explorer//Schedule Builder//EN',
  ]
  lines.push('BEGIN:VTIMEZONE')
  lines.push('TZID:America/New_York')
  lines.push('BEGIN:STANDARD')
  lines.push('DTSTART:20071104T020000')
  lines.push('RRULE:FREQ=YEARLY;BYDAY=1SU;BYMONTH=11')
  lines.push('TZNAME:EST')
  lines.push('TZOFFSETFROM:-0400')
  lines.push('TZOFFSETTO:-0500')
  lines.push('END:STANDARD')
  lines.push('BEGIN:DAYLIGHT')
  lines.push('DTSTART:20070311T020000')
  lines.push('RRULE:FREQ=YEARLY;BYDAY=2SU;BYMONTH=3')
  lines.push('TZNAME:EDT')
  lines.push('TZOFFSETFROM:-0500')
  lines.push('TZOFFSETTO:-0400')
  lines.push('END:DAYLIGHT')
  lines.push('END:VTIMEZONE')
  const first = Date.parse(firstDay + 'T00:00:00Z')
  const last = Date.parse(lastDay + 'T00:00:00Z')
  const dayNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
  if (
    !Number.isFinite(first) ||
    !Number.isFinite(last) ||
    last < first ||
    last - first > 366 * 86400000
  ) {
    throw new RangeError('Choose a teaching period of up to one year')
  }
  courses
    .filter((c) => c.isOnGrid && courseHasSchedule(c))
    .forEach((course, index) => {
      getMeetingGroups(course).forEach((meeting, meetingIndex) => {
        const start = parseTimeParts(meeting.start)
        const end = parseTimeParts(meeting.end)
        const days = meeting.days.map((day) => day.slice(0, 2))
        if (!start || !end || !days.length) return
        let dateBase = ''
        let count = 0
        for (let time = first; time <= last; time += 86400000) {
          const date = new Date(time)
          if (!meeting.days.includes(dayNames[date.getUTCDay()])) continue
          if (!dateBase) dateBase = date.toISOString().slice(0, 10).replace(/-/g, '')
          count += 1
        }
        if (!count) return
        lines.push('BEGIN:VEVENT')
        lines.push(
          `UID:${encodeURIComponent(course.courseCode)}-${firstDay}-${index}-${meetingIndex}@hks-course-explorer`,
        )
        lines.push(`DTSTAMP:${stamp}`)
        lines.push(`SUMMARY:${escapeIcsText(course.courseCode)} ${escapeIcsText(course.title)}`)
        lines.push(
          `DTSTART;TZID=America/New_York:${dateBase}T${String(start.hours).padStart(2, '0')}${String(start.minutes).padStart(2, '0')}00`,
        )
        lines.push(
          `DTEND;TZID=America/New_York:${dateBase}T${String(end.hours).padStart(2, '0')}${String(end.minutes).padStart(2, '0')}00`,
        )
        lines.push(`RRULE:FREQ=WEEKLY;BYDAY=${days.join(',')};COUNT=${count}`)
        if (meeting.location) lines.push(`LOCATION:${escapeIcsText(meeting.location)}`)
        lines.push('END:VEVENT')
      })
    })
  lines.push('END:VCALENDAR')
  return lines.includes('BEGIN:VEVENT') ? lines.join('\r\n') + '\r\n' : ''
}
