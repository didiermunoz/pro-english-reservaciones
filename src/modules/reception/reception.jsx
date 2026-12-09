import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../../Services/api'
import { getLevel, LEVELS } from '../../Services/levels'
import { formatModality, getContractExpiry } from '../../Services/scheduleUtils'
import { useStudent } from '../../Services/useStudent'
import ClosedDaysPanel from './ClosedDaysPanel'
import './reception.css'
import './reception-api.css'

const todayKey = () => {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
}

const emptyForm = { matricula: '', name: '', level: '', modality: '', contractEnd: '', weeklyHours: 6, rosetta: '', rosettaPlan: '', rosettaTotalHours: 24 }
const STATUS_LABELS = { Confirmada: 'Pendiente', Completada: 'Asistió', 'No asistio': 'No asistió', Cancelada: 'Cancelada' }
const emptyRoomForm = { name: '', teacher: '', capacity: 10, isRosetta: false }
const ROSETTA_PLAN_LABELS = { ilimitado: 'Ilimitado (usa horas semanales)', paquete: 'Paquete de horas', ninguno: 'No toma Rosetta' }
const formatRosetta = (rosetta) => {
  if (rosetta?.plan === 'ilimitado') return 'Ilimitado'
  if (rosetta?.plan === 'paquete') return `${rosetta.usedHours}/${rosetta.totalHours} h`
  return 'No'
}

// Suma meses a una fecha AAAA-MM-DD igual que MySQL (31 ene + 1 mes = 28/29 feb).
const addMonthsToDateKey = (dateKey, months) => {
  const [year, month, day] = dateKey.split('-').map(Number)
  const target = new Date(Date.UTC(year, month - 1 + months, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(day, lastDay))
  return target.toISOString().slice(0, 10)
}

const formatShortDate = (dateKey) => (dateKey ? new Date(`${dateKey}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

export default function Reception() {
  const navigate = useNavigate()
  const { token, user, logout } = useStudent()
  // Cuenta "monitor": puede navegar y consultar todo, pero no modificar nada.
  const readOnly = user?.role === 'monitor'
  const [tab, setTab] = useState('students')
  const [students, setStudents] = useState([])
  const [reservations, setReservations] = useState([])
  const [rooms, setRooms] = useState([])
  const [date, setDate] = useState(todayKey)
  const [query, setQuery] = useState('')
  const [levelFilter, setLevelFilter] = useState('')
  const [studentSort, setStudentSort] = useState('matricula')
  const [reservationHour, setReservationHour] = useState('')
  const [reservationStatus, setReservationStatus] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState(null)
  const [pendingDelete, setPendingDelete] = useState(null)
  const [pendingPasswordReset, setPendingPasswordReset] = useState(null)
  const [notice, setNotice] = useState('')
  // Aviso importante al centro de la pantalla (por ejemplo, matrícula repetida) para que no pase desapercibido.
  const [formAlert, setFormAlert] = useState(null)
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [roomForm, setRoomForm] = useState(emptyRoomForm)
  const [editingRoomId, setEditingRoomId] = useState(null)
  const [pendingRoomDelete, setPendingRoomDelete] = useState(null)
  // Extensión de contrato: meses a extender y confirmación dentro de la página.
  const [extensionMonths, setExtensionMonths] = useState('')
  const [pendingExtension, setPendingExtension] = useState(null)

  const loadStudents = useCallback(async () => {
    const result = await api.receptionStudents(token)
    setStudents(result.students || [])
  }, [token])

  const loadReservations = useCallback(async () => {
    const result = await api.receptionReservations(token, date, reservationStatus)
    setReservations(result.reservations || [])
  }, [token, date, reservationStatus])

  const loadRooms = useCallback(async () => {
    const result = await api.receptionRooms(token)
    setRooms(result.rooms || [])
  }, [token])

  const reload = useCallback(async () => {
    try {
      await Promise.all([loadStudents(), loadReservations(), loadRooms()])
    } catch (error) {
      setNotice(error.message)
    } finally {
      setLoading(false)
    }
  }, [loadStudents, loadReservations, loadRooms])

  useEffect(() => {
    let active = true
    Promise.all([api.receptionStudents(token), api.receptionReservations(token, date, reservationStatus), api.receptionRooms(token)])
      .then(([studentResult, reservationResult, roomResult]) => {
        if (!active) return
        setStudents(studentResult.students || [])
        setReservations(reservationResult.reservations || [])
        setRooms(roomResult.rooms || [])
      })
      .catch((error) => { if (active) setNotice(error.message) })
      .finally(() => { if (active) setLoading(false) })
    const interval = window.setInterval(() => {
      Promise.all([loadStudents(), loadReservations(), loadRooms()]).catch((error) => setNotice(error.message))
    }, 30000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [token, date, reservationStatus, loadStudents, loadReservations, loadRooms])

  // Búsqueda + filtro por nivel + orden (matrícula, nombre o contratos más próximos a vencer).
  const today = todayKey()
  const compareByExpiry = (a, b) => {
    const endA = a.contract?.endDate || ''
    const endB = b.contract?.endDate || ''
    // Primero los vigentes que vencen antes; después los ya vencidos (el más reciente primero); al final los que no tienen contrato.
    const groupOf = (end) => (!end ? 2 : end < today ? 1 : 0)
    const groupA = groupOf(endA)
    const groupB = groupOf(endB)
    if (groupA !== groupB) return groupA - groupB
    if (groupA === 0) return endA.localeCompare(endB)
    if (groupA === 1) return endB.localeCompare(endA)
    return 0
  }
  const studentComparators = {
    matricula: (a, b) => String(a.matricula).localeCompare(String(b.matricula), 'es', { numeric: true }),
    nombre: (a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }),
    vencimiento: (a, b) => compareByExpiry(a, b) || String(a.matricula).localeCompare(String(b.matricula), 'es', { numeric: true }),
  }
  const filteredStudents = students
    .filter((student) => `${student.name} ${student.matricula}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .filter((student) => !levelFilter || (levelFilter === 'none' ? !student.level : student.level === levelFilter))
    .sort(studentComparators[studentSort])
  const reservationHours = [...new Set(reservations.map((reservation) => reservation.startTime))].sort()
  const filteredReservations = reservations.filter((reservation) => (
    `${reservation.student} ${reservation.studentId}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
    && (!reservationHour || reservation.startTime === reservationHour)
  ))
  const duplicateStudent = form.matricula.trim()
    ? students.find((student) => student.id !== editingId && student.matricula.trim().toLowerCase() === form.matricula.trim().toLowerCase())
    : null

  const startEdit = (student) => {
    setEditingId(student.id)
    setForm({
      matricula: student.matricula,
      name: student.name,
      level: student.level || '',
      modality: ['Presencial', 'En Linea'].includes(student.contract?.modality) ? student.contract.modality : '',
      contractEnd: student.contract?.endDate || '',
      weeklyHours: student.contract?.weeklyHours || 6,
      rosetta: '',
      rosettaPlan: student.rosetta?.plan || 'ninguno',
      rosettaTotalHours: student.rosetta?.totalHours ?? 24,
    })
    setNotice('')
    setTemporaryPassword('')
    setExtensionMonths('')
  }

  const resetForm = () => {
    setEditingId(null)
    setForm(emptyForm)
    setExtensionMonths('')
  }

  const submitStudent = async (event) => {
    event.preventDefault()
    if (!form.matricula.trim() || !form.name.trim()) {
      setNotice('Campos obligatorios incompletos.')
      return
    }
    if (!form.level) {
      setNotice('Selecciona un nivel válido.')
      return
    }
    if (duplicateStudent) {
      setFormAlert({ title: 'Matrícula ya registrada', message: `La matrícula ${duplicateStudent.matricula} ya pertenece a ${duplicateStudent.name}. Escribe una matrícula diferente.` })
      return
    }
    if (!editingId && !form.rosetta) {
      setNotice('Indica si el estudiante toma Rosetta.')
      return
    }
    const hasContractDetails = Boolean(form.modality || form.contractEnd)
    const studentHasContract = Boolean(students.find((student) => student.id === editingId)?.contract)
    if (Boolean(form.modality) !== Boolean(form.contractEnd) || ((!editingId || studentHasContract) && !hasContractDetails)) {
      setNotice('Indica modalidad y vencimiento.')
      return
    }
    setSaving(true)
    setNotice('')
    setTemporaryPassword('')
    try {
      const studentData = { matricula: form.matricula.trim(), name: form.name.trim(), level: form.level, weeklyHours: Number(form.weeklyHours) }
      if (form.modality && form.contractEnd) Object.assign(studentData, { modality: form.modality, contractEnd: form.contractEnd })
      if (editingId) {
        studentData.rosettaPlan = form.rosettaPlan
        if (form.rosettaPlan === 'paquete') studentData.rosettaTotalHours = Number(form.rosettaTotalHours)
        await api.updateStudent(token, editingId, studentData)
        setNotice('Datos del estudiante actualizados.')
      } else {
        const result = await api.createStudent(token, { ...studentData, rosetta: form.rosetta })
        setTemporaryPassword(result.temporaryPassword)
        setNotice('Estudiante registrado. Entrega esta contraseña temporal para su primer acceso:')
      }
      resetForm()
      await Promise.all([loadStudents(), loadReservations()])
    } catch (error) {
      if (error.code === 'DUPLICATE_RECORD') setFormAlert({ title: 'Matrícula ya registrada', message: `${error.message} Escribe una matrícula diferente.` })
      else setNotice(error.message)
    } finally {
      setSaving(false)
    }
  }

  const closeFormAlert = () => {
    setFormAlert(null)
    const field = document.getElementById('student-matricula')
    field?.focus()
    field?.select()
  }

  const deleteStudent = async () => {
    if (!pendingDelete) return
    setSaving(true)
    setNotice('')
    try {
      await api.deleteStudent(token, pendingDelete.id)
      setPendingDelete(null)
      setNotice('Estudiante eliminado.')
      await Promise.all([loadStudents(), loadReservations()])
    } catch (error) {
      setNotice(error.message)
    } finally {
      setSaving(false)
    }
  }

  const editingStudent = editingId ? students.find((student) => student.id === editingId) : null

  const askContractExtension = () => {
    const months = Number(extensionMonths)
    if (!editingStudent?.contract?.endDate) return
    if (!Number.isInteger(months) || months < 1 || months > 36) {
      setNotice('Indica cuántos meses se extiende el contrato (de 1 a 36).')
      return
    }
    setNotice('')
    setPendingExtension({ student: editingStudent, months, endDate: editingStudent.contract.endDate, newEndDate: addMonthsToDateKey(editingStudent.contract.endDate, months) })
  }

  const extendContract = async () => {
    if (!pendingExtension) return
    setSaving(true)
    setNotice('')
    setTemporaryPassword('')
    try {
      const result = await api.extendContract(token, pendingExtension.student.id, pendingExtension.months)
      setPendingExtension(null)
      setExtensionMonths('')
      if (result.student?.contract?.endDate) setForm((current) => ({ ...current, contractEnd: result.student.contract.endDate }))
      setNotice(result.message)
      await loadStudents()
    } catch (error) {
      setPendingExtension(null)
      setNotice(error.message)
    } finally {
      setSaving(false)
    }
  }

  const resetStudentPassword = async () => {
    if (!pendingPasswordReset) return
    setSaving(true)
    setNotice('')
    setTemporaryPassword('')
    try {
      const result = await api.resetStudentPassword(token, pendingPasswordReset.id)
      setPendingPasswordReset(null)
      setTemporaryPassword(result.temporaryPassword)
      setNotice('Contraseña restablecida. Entrega esta contraseña temporal al estudiante:')
    } catch (error) {
      setNotice(error.message)
    } finally {
      setSaving(false)
    }
  }

  const updateReservationStatus = async (reservation, status) => {
    setSaving(true)
    setNotice('')
    try {
      await api.updateReceptionReservation(token, reservation.id, status)
      await Promise.all([loadStudents(), loadReservations()])
      setNotice('Estado de asistencia actualizado.')
    } catch (error) {
      setNotice(error.message)
    } finally {
      setSaving(false)
    }
  }

  const editRoom = (room) => {
    setEditingRoomId(room.id)
    setRoomForm({ name: room.name, teacher: room.teacher || room.morningTeacher || '', capacity: room.capacity, isRosetta: Boolean(room.isRosetta) })
  }

  const saveRoom = async (event) => {
    event.preventDefault()
    setSaving(true)
    setNotice('')
    try {
      const payload = { ...roomForm, capacity: Number(roomForm.capacity) }
      if (editingRoomId) await api.updateRoom(token, editingRoomId, payload)
      else await api.createRoom(token, payload)
      setRoomForm(emptyRoomForm)
      setEditingRoomId(null)
      setNotice(editingRoomId ? 'Salón actualizado.' : 'Salón registrado.')
      await loadRooms()
    } catch (error) {
      setNotice(error.message)
    } finally {
      setSaving(false)
    }
  }

  const deleteRoom = async () => {
    if (!pendingRoomDelete) return
    setSaving(true)
    try {
      const result = await api.deleteRoom(token, pendingRoomDelete.id)
      setNotice(result.message || 'Salón eliminado.')
      await loadRooms()
    } catch (error) {
      setNotice(error.message)
    } finally {
      // Se cierra el diálogo también si hubo error, para que el aviso quede visible.
      setPendingRoomDelete(null)
      setSaving(false)
    }
  }

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <main className="reception-workspace">
      <header className="reception-header">
        <div><p className="eyebrow">GESTIÓN ACADÉMICA</p><h1>Recepción</h1><p>Sesión: {user.name}{readOnly && <span className="reception-readonly-badge">Solo consulta</span>}</p></div>
        <button type="button" className="reception-logout" onClick={handleLogout}>Cerrar sesión</button>
      </header>

      {readOnly && <p className="reception-readonly-banner" role="status"><span aria-hidden="true">👁️</span> Estás en modo <strong>solo consulta</strong>: puedes revisar toda la información, pero no hacer cambios.</p>}
      <nav className="reception-tabs" aria-label="Módulos de recepción">
        <button className={tab === 'students' ? 'active' : ''} type="button" onClick={() => setTab('students')}>Estudiantes <span>{students.length}</span></button>
        <button className={tab === 'reservations' ? 'active' : ''} type="button" onClick={() => setTab('reservations')}>Reservas <span>{reservations.length}</span></button>
        <button className={tab === 'rooms' ? 'active' : ''} type="button" onClick={() => setTab('rooms')}>Salones <span>{rooms.length}</span></button>
        <button className={tab === 'closures' ? 'active' : ''} type="button" onClick={() => setTab('closures')}>Días cerrados</button>
        <button type="button" onClick={() => navigate('/recepcion/asignacion-diaria')}>Asignación Diaria de Salones</button>
      </nav>

      {notice && <div className="reception-notice" role="status">{notice}{temporaryPassword && <strong className="temporary-password">{temporaryPassword}</strong>}</div>}

      <section className="reception-panel">
        {tab !== 'closures' && <div className="reception-toolbar">
          <label className="reception-search">Buscar<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nombre o matrícula" /></label>
          {tab === 'students' && <>
            <label className="reception-filter" htmlFor="student-level-filter">Nivel
              <select id="student-level-filter" value={levelFilter} onChange={(event) => setLevelFilter(event.target.value)}>
                <option value="">Todos</option>
                {LEVELS.map((level) => <option key={level.code} value={level.code}>{level.code} — {level.name}</option>)}
                <option value="none">Sin nivel</option>
              </select>
            </label>
            <label className="reception-filter" htmlFor="student-sort">Ordenar por
              <select id="student-sort" value={studentSort} onChange={(event) => setStudentSort(event.target.value)}>
                <option value="matricula">Matrícula</option>
                <option value="nombre">Nombre (A-Z)</option>
                <option value="vencimiento">Vencimiento más próximo</option>
              </select>
            </label>
          </>}
          {tab === 'reservations' && <>
            <label className="reception-date">Fecha<input type="date" value={date} onChange={(event) => { setDate(event.target.value); setReservationHour('') }} /></label>
            <label>Estado<select value={reservationStatus} onChange={(event) => { setReservationStatus(event.target.value); setReservationHour('') }}><option value="">Sin cancelar</option><option value="Confirmada">Pendiente</option><option value="Cancelada">Cancelada</option><option value="Completada">Asistió</option><option value="No asistio">No asistió</option></select></label>
          </>}
          <button type="button" className="reception-refresh" disabled={loading} onClick={() => { setLoading(true); setNotice(''); reload() }}>{loading ? 'Consultando...' : 'Actualizar datos'}</button>
        </div>}

        {tab === 'students' ? <div className={`reception-management-grid${readOnly ? ' is-readonly' : ''}`}>
          <section className="reception-list-section">
            <div className="reception-section-heading"><h2>Estudiantes registrados</h2><span>{filteredStudents.length} {filteredStudents.length === 1 ? 'resultado' : 'resultados'}{levelFilter || query.trim() ? ` de ${students.length}` : ''}</span></div>
            {loading ? <p className="reception-empty">Cargando estudiantes...</p> : filteredStudents.length === 0 ? <p className="reception-empty">No hay estudiantes que coincidan con la búsqueda.</p> : <div className="reception-table-wrap"><table className="reception-table"><thead><tr><th>Matrícula</th><th>Nombre completo</th><th>Nivel</th><th>Contrato</th><th>Vencimiento</th><th>Rosetta</th><th>Reservas activas</th>{!readOnly && <th>Acciones</th>}</tr></thead><tbody>
              {filteredStudents.map((student) => <tr key={student.id}>
                <td>{student.matricula}</td><td>{student.name}</td>
                <td>{student.level ? <><span className="reception-level-badge" data-level={student.level} title={getLevel(student.level)?.name}>{student.level}</span> <small>{getLevel(student.level)?.name}</small></> : 'Sin asignar'}</td>
                <td>{student.contract ? `${student.contract.weeklyHours} h/semana · ${formatModality(student.contract.modality)}` : 'Sin contrato activo'}</td>
                <td>{student.contract?.endDate ? (() => {
                  const expiry = getContractExpiry(student.contract.endDate)
                  const statusText = expiry.status === 'expired' ? `Vencido hace ${Math.abs(expiry.days)} d` : expiry.status === 'soon' ? expiry.days === 0 ? 'Vence hoy' : `Vence en ${expiry.days} d` : 'Vigente'
                  return <>{new Date(`${student.contract.endDate}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })} <span className="reception-expiry-badge" data-status={expiry.status}>{statusText}</span>{student.contract.extension && <span className="reception-expiry-badge reception-extension-badge" title={`${student.contract.extension.count === 1 ? '1 extensión' : `${student.contract.extension.count} extensiones`}; la última el ${formatShortDate(student.contract.extension.lastDate)}`}>Extendido +{student.contract.extension.totalMonths} m</span>}</>
                })() : '—'}</td>
                <td>{formatRosetta(student.rosetta)}</td>
                <td>{student.activeReservations}</td>
                {!readOnly && <td className="reception-row-actions"><button type="button" onClick={() => startEdit(student)}>Editar</button><button type="button" onClick={() => { setNotice(''); setTemporaryPassword(''); setPendingPasswordReset(student) }}>Restablecer contraseña</button><button type="button" className="danger" onClick={() => setPendingDelete(student)}>Eliminar</button></td>}
              </tr>)}
            </tbody></table></div>}
          </section>

          {!readOnly && <form className="reception-student-form" onSubmit={submitStudent}>
            <h2>{editingId ? 'Editar estudiante' : 'Registrar estudiante'}</h2>
            <label htmlFor="student-matricula">Matrícula<input id="student-matricula" className={duplicateStudent ? 'is-invalid' : undefined} aria-invalid={Boolean(duplicateStudent)} aria-describedby={duplicateStudent ? 'student-matricula-error' : undefined} value={form.matricula} onChange={(event) => setForm({ ...form, matricula: event.target.value })} required /></label>
            {duplicateStudent && <p className="reception-field-error" id="student-matricula-error" role="alert">Esta matrícula ya está registrada a nombre de {duplicateStudent.name}.</p>}
            <label htmlFor="student-name">Nombre completo<input id="student-name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
            <label htmlFor="student-level">Nivel<select id="student-level" value={form.level} onChange={(event) => setForm({ ...form, level: event.target.value })} required><option value="" disabled>Selecciona un nivel</option>{LEVELS.map((level) => <option key={level.code} value={level.code}>{level.code} — {level.name}</option>)}</select></label>
            <label htmlFor="student-weekly-hours">Horas semanales<input id="student-weekly-hours" type="number" min="1" step="1" value={form.weeklyHours} onChange={(event) => setForm({ ...form, weeklyHours: event.target.value })} required /></label>
            <label htmlFor="student-modality">Modalidad<select id="student-modality" value={form.modality} onChange={(event) => setForm({ ...form, modality: event.target.value })} required={!editingId || Boolean(students.find((student) => student.id === editingId)?.contract)}><option value="" disabled>Selecciona modalidad</option><option value="Presencial">Presencial</option><option value="En Linea">En línea</option></select></label>
            <label htmlFor="student-contract-end">Vencimiento de contrato<input id="student-contract-end" type="date" value={form.contractEnd} onChange={(event) => setForm({ ...form, contractEnd: event.target.value })} required={!editingId || Boolean(students.find((student) => student.id === editingId)?.contract)} /></label>
            {!editingId ? <label htmlFor="student-rosetta">¿Toma Rosetta? (24 horas aparte de sus clases)<select id="student-rosetta" value={form.rosetta} onChange={(event) => setForm({ ...form, rosetta: event.target.value })} required><option value="" disabled>Selecciona una opción</option><option value="si">Sí</option><option value="no">No</option></select></label>
              : <>
                <label htmlFor="student-rosetta-plan">Rosetta<select id="student-rosetta-plan" value={form.rosettaPlan} onChange={(event) => setForm({ ...form, rosettaPlan: event.target.value })}>{Object.entries(ROSETTA_PLAN_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                {form.rosettaPlan === 'paquete' && <label htmlFor="student-rosetta-hours">Horas totales de Rosetta<input id="student-rosetta-hours" type="number" min="0" step="1" value={form.rosettaTotalHours} onChange={(event) => setForm({ ...form, rosettaTotalHours: event.target.value })} required /></label>}
              </>}
            {editingStudent?.contract?.endDate && <div className="reception-extension-box">
              <p className="reception-extension-title">Extender contrato</p>
              <p className="reception-extension-help">Usa esta opción cuando no es una renovación normal: queda registrado como extensión. Vence el {formatShortDate(editingStudent.contract.endDate)}{editingStudent.contract.extension ? ` (ya extendido +${editingStudent.contract.extension.totalMonths} m)` : ''}.</p>
              <div className="reception-extension-row">
                <label htmlFor="student-extension-months">Meses a extender<input id="student-extension-months" type="number" min="1" max="36" step="1" inputMode="numeric" placeholder="Ej. 2" value={extensionMonths} onChange={(event) => setExtensionMonths(event.target.value)} /></label>
                <button type="button" className="secondary" disabled={saving || !extensionMonths} onClick={askContractExtension}>Extender</button>
              </div>
            </div>}
            {!editingId && <p>Se generará una contraseña temporal segura; se mostrará una sola vez al guardar.</p>}
            <button type="submit" disabled={saving}>{saving ? 'Guardando...' : editingId ? 'Guardar cambios' : 'Registrar estudiante'}</button>
            {editingId && <button className="secondary" type="button" onClick={resetForm}>Cancelar edición</button>}
          </form>}
        </div> : tab === 'reservations' ? <section className="reception-list-section">
          <details className="reception-hour-filter">
            <summary>{reservationHour ? `Filtrar por hora · ${reservationHour}` : 'Filtrar por hora'}</summary>
            <label htmlFor="reservation-hour">Hora de inicio
              <select id="reservation-hour" value={reservationHour} onChange={(event) => setReservationHour(event.target.value)}>
                <option value="">Todas las horas</option>
                {reservationHours.map((hour) => <option key={hour} value={hour}>{hour}</option>)}
              </select>
            </label>
          </details>
          <div className="reception-section-heading"><h2>Reservas del {new Date(`${date}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })}</h2><span>{filteredReservations.length} resultados</span></div>
          {loading ? <p className="reception-empty">Cargando reservas...</p> : filteredReservations.length === 0 ? <p className="reception-empty">No hay reservas para esta fecha.</p> : <div className="reception-table-wrap"><table className="reception-table"><thead><tr><th>Hora</th><th>Estudiante</th><th>Nivel</th><th>Tipo</th><th>Modalidad</th><th>Estado</th><th>Asistencia</th></tr></thead><tbody>
            {filteredReservations.map((reservation) => <tr key={reservation.id}>
              <td>{reservation.startTime} - {reservation.endTime}</td><td>{reservation.student}<small>{reservation.studentId}</small></td><td>{reservation.level ? <span className="reception-level-badge" data-level={reservation.level} title={getLevel(reservation.level)?.name}>{reservation.level}</span> : '—'}</td><td>{reservation.lesson}</td><td>{reservation.modality}</td><td className={`reservation-status status-${reservation.status.toLowerCase().replace(/\s+/g, '-')}`}>{STATUS_LABELS[reservation.status] || reservation.status}</td>
              <td>{readOnly ? STATUS_LABELS[reservation.status] || reservation.status : <select value={reservation.status} disabled={saving} onChange={(event) => updateReservationStatus(reservation, event.target.value)}><option value="Confirmada">Pendiente</option><option value="Completada">Asistió</option><option value="No asistio">No asistió</option><option value="Cancelada">Cancelada</option></select>}</td>
            </tr>)}
          </tbody></table></div>}
        </section> : tab === 'rooms' ? <div className={`reception-management-grid${readOnly ? ' is-readonly' : ''}`}>
          <section className="reception-list-section">
            <div className="reception-section-heading"><h2>Salones registrados</h2><span>{rooms.length} resultados</span></div>
            {loading ? <p className="reception-empty">Cargando salones...</p> : rooms.length === 0 ? <p className="reception-empty">No hay salones registrados.</p> : <div className="reception-table-wrap"><table className="reception-table"><thead><tr><th>Salón</th><th>Maestro</th><th>Aforo</th><th>Tipo</th>{!readOnly && <th>Acciones</th>}</tr></thead><tbody>
              {rooms.map((room) => <tr key={room.id}><td>{room.name}</td><td>{room.teacher}</td><td>{room.capacity}</td><td>{room.isRosetta ? <span className="reception-rosetta-badge">Rosetta</span> : 'Clases'}</td>{!readOnly && <td className="reception-row-actions"><button type="button" onClick={() => editRoom(room)}>Editar</button><button type="button" className="danger" onClick={() => setPendingRoomDelete(room)}>Eliminar</button></td>}</tr>)}
            </tbody></table></div>}
          </section>
          {!readOnly && <form className="reception-student-form" onSubmit={saveRoom}>
            <h2>{editingRoomId ? 'Editar salón' : 'Registrar salón'}</h2>
            <label htmlFor="room-name">Nombre<input id="room-name" value={roomForm.name} onChange={(event) => setRoomForm({ ...roomForm, name: event.target.value })} required /></label>
            <label htmlFor="room-teacher">Maestro<input id="room-teacher" maxLength="100" value={roomForm.teacher} onChange={(event) => setRoomForm({ ...roomForm, teacher: event.target.value })} required /></label>
            <label htmlFor="room-capacity">{roomForm.isRosetta ? 'Lugares de Rosetta por hora' : 'Aforo máximo'}<input id="room-capacity" type="number" min="1" value={roomForm.capacity} onChange={(event) => setRoomForm({ ...roomForm, capacity: event.target.value })} required /></label>
            <label className="reception-checkbox" htmlFor="room-rosetta"><input id="room-rosetta" type="checkbox" checked={roomForm.isRosetta} onChange={(event) => setRoomForm({ ...roomForm, isRosetta: event.target.checked })} /> Es el salón de Rosetta</label>
            <button type="submit" disabled={saving}>{saving ? 'Guardando...' : editingRoomId ? 'Guardar cambios' : 'Registrar salón'}</button>
            {editingRoomId && <button className="secondary" type="button" onClick={() => { setEditingRoomId(null); setRoomForm(emptyRoomForm) }}>Cancelar edición</button>}
          </form>}
        </div> : tab === 'closures' ? <ClosedDaysPanel token={token} readOnly={readOnly} /> : null}
      </section>

      {formAlert && <div className="reception-dialog-backdrop"><section className="reception-dialog reception-dialog-alert" role="alertdialog" aria-modal="true" aria-labelledby="form-alert-heading" aria-describedby="form-alert-text" onKeyDown={(event) => { if (event.key === 'Escape') closeFormAlert() }}><h2 id="form-alert-heading"><span aria-hidden="true">⚠️</span> {formAlert.title}</h2><p id="form-alert-text">{formAlert.message}</p><div><button type="button" autoFocus onClick={closeFormAlert}>Entendido</button></div></section></div>}
      {pendingDelete && <div className="reception-dialog-backdrop"><section className="reception-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-heading"><h2 id="delete-heading">Eliminar estudiante</h2><p>Se eliminará a {pendingDelete.name} y sus reservas asociadas.</p><div><button type="button" className="danger" disabled={saving} onClick={deleteStudent}>{saving ? 'Eliminando...' : 'Eliminar'}</button><button type="button" onClick={() => setPendingDelete(null)}>Cancelar</button></div></section></div>}
      {pendingPasswordReset && <div className="reception-dialog-backdrop"><section className="reception-dialog" role="alertdialog" aria-modal="true" aria-labelledby="reset-password-heading"><h2 id="reset-password-heading">Restablecer contraseña</h2><p>Se generará una contraseña temporal nueva para {pendingPasswordReset.name}. La contraseña actual dejará de funcionar.</p><div><button type="button" disabled={saving} onClick={resetStudentPassword}>{saving ? 'Restableciendo...' : 'Restablecer contraseña'}</button><button type="button" disabled={saving} onClick={() => setPendingPasswordReset(null)}>Cancelar</button></div></section></div>}
      {pendingExtension && <div className="reception-dialog-backdrop"><section className="reception-dialog" role="alertdialog" aria-modal="true" aria-labelledby="extension-heading" onKeyDown={(event) => { if (event.key === 'Escape' && !saving) setPendingExtension(null) }}><h2 id="extension-heading">Extender contrato</h2><p>Se extenderá el contrato de {pendingExtension.student.name} ({pendingExtension.student.matricula}) <strong>{pendingExtension.months} {pendingExtension.months === 1 ? 'mes' : 'meses'}</strong>: vence el {formatShortDate(pendingExtension.endDate)} y pasará a vencer el <strong>{formatShortDate(pendingExtension.newEndDate)}</strong>. Quedará marcado como extensión.</p><div><button type="button" autoFocus disabled={saving} onClick={extendContract}>{saving ? 'Extendiendo...' : 'Sí, extender'}</button><button type="button" disabled={saving} onClick={() => setPendingExtension(null)}>Cancelar</button></div></section></div>}
      {pendingRoomDelete && <div className="reception-dialog-backdrop"><section className="reception-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-room-heading"><h2 id="delete-room-heading">Eliminar salón</h2><p>¿Eliminar {pendingRoomDelete.name}? Si tiene reservas anteriores, se conserva su historial y el salón deja de aparecer.</p><div><button type="button" className="danger" disabled={saving} onClick={deleteRoom}>{saving ? 'Eliminando...' : 'Eliminar'}</button><button type="button" onClick={() => setPendingRoomDelete(null)}>Cancelar</button></div></section></div>}
    </main>
  )
}
