import { useCallback, useEffect, useState } from 'react'
import { api } from '../../Services/api'

const todayKey = () => {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
}

const longDate = (dateKey) => {
  const text = new Date(`${dateKey}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// Mismo horario que la API: lunes a viernes 7–21 h, sábado 8–15 h, domingo sin clases.
const classHoursFor = (dateKey) => {
  if (!dateKey) return null
  const day = new Date(`${dateKey}T12:00:00`).getDay()
  if (day === 0) return null
  return day === 6 ? { start: 8, end: 15 } : { start: 7, end: 21 }
}

const hourLabel = (hour) => `${String(hour).padStart(2, '0')}:00`
const emptyForm = { date: '', type: 'Cerrado', closeHour: '', reason: '' }

export default function ClosedDaysPanel({ token, readOnly = false }) {
  const [closures, setClosures] = useState([])
  const [form, setForm] = useState(emptyForm)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  // Confirmaciones dentro de la página (no ventanas del navegador).
  const [pendingCancelConfirm, setPendingCancelConfirm] = useState(null)
  const [pendingRemove, setPendingRemove] = useState(null)

  const loadClosures = useCallback(async () => {
    try {
      const result = await api.receptionClosures(token)
      setClosures(result.closures || [])
    } catch (error) {
      setNotice(error.message)
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    let active = true
    api.receptionClosures(token)
      .then((result) => { if (active) setClosures(result.closures || []) })
      .catch((error) => { if (active) setNotice(error.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token])

  const hours = classHoursFor(form.date)
  const closeHourOptions = hours ? Array.from({ length: hours.end - hours.start - 1 }, (_, index) => hours.start + 1 + index) : []

  const submitClosure = async (payload) => {
    setSaving(true)
    setNotice('')
    try {
      const result = await api.saveReceptionClosure(token, payload)
      setPendingCancelConfirm(null)
      setNotice(result.message)
      setForm(emptyForm)
      await loadClosures()
    } catch (error) {
      // Hay alumnos con clase reservada en ese horario: se pide confirmación dentro de la página.
      if (error.code === 'CLOSURE_HAS_RESERVATIONS') setPendingCancelConfirm({ message: error.message, payload })
      else {
        setPendingCancelConfirm(null)
        setNotice(error.message)
      }
    } finally {
      setSaving(false)
    }
  }

  const save = (event) => {
    event.preventDefault()
    if (!hours) {
      setNotice('Ese día es domingo: ya no hay clases.')
      return
    }
    const payload = { date: form.date, type: form.type, reason: form.reason.trim() }
    if (form.type === 'Cierre temprano') payload.closeHour = Number(form.closeHour)
    submitClosure(payload)
  }

  const keepReservations = () => {
    setPendingCancelConfirm(null)
    setNotice('No se guardó el día. Las reservas siguen como estaban.')
  }

  const remove = async () => {
    if (!pendingRemove) return
    setSaving(true)
    setNotice('')
    try {
      const result = await api.deleteReceptionClosure(token, pendingRemove.date)
      setNotice(result.message)
      await loadClosures()
    } catch (error) {
      setNotice(error.message)
    } finally {
      setSaving(false)
      setPendingRemove(null)
    }
  }

  return (
    <div className={`reception-management-grid closed-days${readOnly ? ' is-readonly' : ''}`}>
      <section className="reception-list-section">
        <div className="reception-section-heading"><h2>Días cerrados y cierres temprano</h2><span>{closures.length} próximos</span></div>
        <p className="closed-days-help">Esos días los alumnos no pueden reservar (o solo hasta la hora de cierre) y la pantalla TV avisa que la academia está cerrada.</p>
        {notice && <p className="reception-notice" role="status">{notice}</p>}
        {loading ? <p className="reception-empty">Cargando...</p> : closures.length === 0 ? <p className="reception-empty">No hay días cerrados próximos.</p> : <div className="reception-table-wrap"><table className="reception-table"><thead><tr><th>Fecha</th><th>Tipo</th><th>Horario</th><th>Motivo</th>{!readOnly && <th>Acciones</th>}</tr></thead><tbody>
          {closures.map((closure) => <tr key={closure.date}>
            <td>{longDate(closure.date)}</td>
            <td><span className={`closed-days-badge${closure.type === 'Cerrado' ? ' is-closed' : ''}`}>{closure.type === 'Cerrado' ? 'Cerrado' : 'Cierra temprano'}</span></td>
            <td>{closure.type === 'Cerrado' ? 'Sin clases' : `Clases hasta las ${hourLabel(closure.closeHour)}`}</td>
            <td>{closure.reason || '—'}</td>
            {!readOnly && <td className="reception-row-actions"><button type="button" className="danger" disabled={saving} onClick={() => setPendingRemove(closure)}>Quitar</button></td>}
          </tr>)}
        </tbody></table></div>}
      </section>

      {!readOnly && <form className="reception-student-form" onSubmit={save}>
        <h2>Marcar un día</h2>
        <label htmlFor="closure-date">Fecha<input id="closure-date" type="date" min={todayKey()} value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value, closeHour: '' })} required /></label>
        {form.date && !hours && <p className="closed-days-warning">Ese día es domingo: ya no hay clases.</p>}
        <label htmlFor="closure-type">¿Qué pasa ese día?
          <select id="closure-type" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value, closeHour: '' })}>
            <option value="Cerrado">Cerrado todo el día (festivo)</option>
            <option value="Cierre temprano">Cierra más temprano</option>
          </select>
        </label>
        {form.type === 'Cierre temprano' && <label htmlFor="closure-hour">Hora de cierre (las clases terminan a esa hora)
          <select id="closure-hour" value={form.closeHour} onChange={(event) => setForm({ ...form, closeHour: event.target.value })} required disabled={!hours}>
            <option value="" disabled>{hours ? 'Selecciona la hora' : 'Primero elige la fecha'}</option>
            {closeHourOptions.map((hour) => <option key={hour} value={hour}>{hourLabel(hour)}</option>)}
          </select>
        </label>}
        <label htmlFor="closure-reason">Motivo (opcional)<input id="closure-reason" maxLength="120" value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} placeholder="Ej. Navidad, junta de maestros" /></label>
        <p>Si ya hay alumnos con clase reservada en ese horario, se te pedirá confirmar antes de cancelar sus reservas.</p>
        <button type="submit" disabled={saving}>{saving ? 'Guardando...' : 'Guardar día'}</button>
      </form>}

      {pendingCancelConfirm && <div className="reception-dialog-backdrop"><section className="reception-dialog reception-dialog-alert" role="alertdialog" aria-modal="true" aria-labelledby="closure-confirm-heading" aria-describedby="closure-confirm-text" onKeyDown={(event) => { if (event.key === 'Escape') keepReservations() }}>
        <h2 id="closure-confirm-heading"><span aria-hidden="true">⚠️</span> Hay alumnos con clase ese día</h2>
        <p id="closure-confirm-text">{pendingCancelConfirm.message} ¿Quieres cancelar esas reservas y guardar el día?</p>
        <div>
          <button type="button" className="danger" disabled={saving} onClick={() => submitClosure({ ...pendingCancelConfirm.payload, cancelReservations: true })}>{saving ? 'Guardando...' : 'Sí, cancelar reservas y guardar'}</button>
          <button type="button" autoFocus disabled={saving} onClick={keepReservations}>No, conservar reservas</button>
        </div>
      </section></div>}

      {pendingRemove && <div className="reception-dialog-backdrop"><section className="reception-dialog" role="alertdialog" aria-modal="true" aria-labelledby="closure-remove-heading" onKeyDown={(event) => { if (event.key === 'Escape') setPendingRemove(null) }}>
        <h2 id="closure-remove-heading">Quitar día cerrado</h2>
        <p>¿Quitar el {longDate(pendingRemove.date)}? Ese día vuelve a tener su horario normal.</p>
        <div>
          <button type="button" className="danger" disabled={saving} onClick={remove}>{saving ? 'Quitando...' : 'Quitar'}</button>
          <button type="button" autoFocus disabled={saving} onClick={() => setPendingRemove(null)}>Cancelar</button>
        </div>
      </section></div>}
    </div>
  )
}
