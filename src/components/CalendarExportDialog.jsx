import { useState } from 'react'

export default function CalendarExportDialog({ dialogRef, year, semester, term, onDownload }) {
  const [firstDay, setFirstDay] = useState('')
  const [error, setError] = useState('')
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="calendar-export-title"
      className="m-auto rounded-xl border p-5 backdrop:bg-black/40"
      style={{ background: 'var(--panel)', color: 'var(--text)' }}
    >
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault()
          const lastDay = new FormData(event.currentTarget).get('lastDay')
          if (onDownload(firstDay, lastDay)) dialogRef.current.close()
          else setError('No grid meetings fall within these dates.')
        }}
      >
        <h2 id="calendar-export-title" className="text-lg font-semibold">
          Export {semester} {year} calendar
        </h2>
        <p>
          Choose the teaching dates for {term === 'FULL' ? 'the full term' : term}. Grid meetings
          repeat weekly within this period.
        </p>
        <label>
          First teaching day{' '}
          <input
            type="date"
            required
            min={year + '-01-01'}
            max={year + '-12-31'}
            value={firstDay}
            onChange={(event) => setFirstDay(event.target.value)}
          />
        </label>
        <label>
          Last teaching day{' '}
          <input
            type="date"
            name="lastDay"
            required
            min={firstDay || year + '-01-01'}
            max={year + '-12-31'}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="flex justify-end gap-4">
          <button type="button" onClick={() => dialogRef.current.close()}>
            Cancel
          </button>
          <button className="font-semibold" type="submit">
            Download iCal
          </button>
        </div>
      </form>
    </dialog>
  )
}
