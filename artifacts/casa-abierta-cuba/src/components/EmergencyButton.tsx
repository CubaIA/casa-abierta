import { SUPPORT_WHATSAPP } from '@/lib/whatsapp';

export function EmergencyButton() {
  const numerosEmergencia = [
    { nombre: 'Policía', tel: '106' },
    { nombre: 'Ambulancia', tel: '104' },
    { nombre: 'Bomberos', tel: '105' },
  ];
  return (
    <details className="fixed bottom-32 right-4 z-50 md:bottom-6">
      <summary className="cursor-pointer rounded-full bg-red-600 px-4 py-2 text-sm font-bold text-white shadow-lg hover:bg-red-700">
        Emergencia
      </summary>
      <div className="mt-2 w-64 rounded-lg border border-red-200 bg-white p-3 text-sm shadow-xl">
        <p className="font-semibold text-red-700">Emergencias en Cuba:</p>
        <ul className="mt-2 space-y-1">
          {numerosEmergencia.map((n) => (
            <li key={n.tel} className="flex items-center justify-between">
              <span>{n.nombre}:</span>
              <a className="text-blue-700 underline" href={`tel:${n.tel}`}>
                {n.tel}
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-2 font-semibold text-red-700">Soporte Casa Abierta:</p>
        <p className="mt-1">
          WhatsApp:{' '}
          <a className="text-blue-700 underline" href={`https://wa.me/${SUPPORT_WHATSAPP}`}>
            +53 56289645
          </a>{' '}
          (Horario 8am - 8pm)
        </p>
      </div>
    </details>
  );
}
