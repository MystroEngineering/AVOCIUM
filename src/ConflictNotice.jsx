import { AlertTriangle } from 'lucide-react';

/** Alerte de conflit d'intérêts possible (voir conflicts.js). N'empêche pas l'enregistrement : l'avocat décide. */
export default function ConflictNotice({ conflicts }) {
  return <div className="conflict" role="alert"><b><AlertTriangle size={16} aria-hidden="true"/> تعارض مصالح محتمل</b><ul>{conflicts.map((item, index) => <li key={index} dir="auto">
    {item.kind === 'client' ? `${item.name}: موكل لدى المكتب.` : `${item.name}: خصم في الملف «${item.dossier.objet || item.dossier.id}».`}</li>)}</ul></div>;
}
