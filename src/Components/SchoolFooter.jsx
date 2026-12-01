import { Link } from 'react-router-dom'
import StudentBrand from './StudentBrand'

// Datos reales de la escuela. Los campos vacíos no se muestran.
const SCHOOL_INFO = {
  phone: '',
  whatsapp: '',
  email: '',
  address: '',
  city: '',
  hours: ['Lunes a viernes: 7:00 a 21:00', 'Sábado: 8:00 a 15:00'],
}

const onlyDigits = (value) => value.replace(/\D/g, '')

export default function SchoolFooter() {
  const { phone, whatsapp, email, address, city, hours } = SCHOOL_INFO
  const mapsQuery = [address, city].filter(Boolean).join(', ')
  const hasContact = Boolean(phone || whatsapp || email)
  const hasSchool = Boolean(mapsQuery || hours.length)

  return (
    <footer className="school-footer">
      <div className="footer-brand">
        <StudentBrand footer />
        <p>Aprende inglés con flexibilidad, acompañamiento y objetivos claros.</p>
      </div>
      <div className="footer-column">
        <strong>Portal</strong>
        <Link to="/home">Agenda</Link>
        <Link to="/perfil">Mi cuenta</Link>
      </div>
      {hasContact && <div className="footer-column">
        <strong>Contacto</strong>
        {phone && <a href={`tel:${onlyDigits(phone)}`}>{phone}</a>}
        {whatsapp && <a href={`https://wa.me/${onlyDigits(whatsapp)}`} target="_blank" rel="noopener noreferrer">WhatsApp {whatsapp}</a>}
        {email && <a href={`mailto:${email}`}>{email}</a>}
      </div>}
      {hasSchool && <div className="footer-column">
        <strong>Escuela</strong>
        {hours.map((line) => <span key={line}>{line}</span>)}
        {mapsQuery && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`} target="_blank" rel="noopener noreferrer">{mapsQuery}</a>}
      </div>}
      <div className="footer-bottom">© {new Date().getFullYear()} Pro English Academy. Todos los derechos reservados.</div>
    </footer>
  )
}
