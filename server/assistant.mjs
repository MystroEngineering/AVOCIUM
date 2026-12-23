import { RULES, REFORM } from '../src/deadlines.js';

const tasks = {
  question: 'Réponds à la question de procédure ou de droit marocain.',
  acte: "Rédige le projet d'acte demandé. Laisse entre crochets toute information manquante, n'invente aucun fait.",
  resume: 'Résume le texte fourni : faits, procédure, prétentions, points à traiter.',
  traduction: "Traduis fidèlement le texte juridique : de l'arabe vers le français, ou du français vers l'arabe.",
};
const reference = RULES.filter(rule => rule.days).map(rule => `- ${rule.fr} : ${rule.days} jours (${rule.article})`).join('\n');
const system = `Tu assistes un avocat inscrit au Maroc. Réponds dans la langue de la demande (français ou arabe juridique marocain).
Tu connais le DOC, le Code de commerce, le Code de la famille et la procédure civile marocaine.
La loi 58-25 (nouveau Code de procédure civile) s'applique depuis le ${REFORM}. Les jugements rendus avant cette date restent soumis aux anciens recours.
Délais de référence depuis cette date :
${reference}
Cite les articles seulement si tu en es sûr et signale par « à vérifier » tout point incertain. N'invente jamais une décision de justice ni un numéro d'arrêt : dis que tu n'as pas accès à une base de jurisprudence.
Termine par une courte liste de ce que l'avocat doit vérifier.`;

export async function askAssistant(ai, { task, messages }) {
  if (!Object.hasOwn(tasks, task) || !Array.isArray(messages) || !messages.length || messages.length > 30) throw new Error('invalid');
  const clean = messages.map(({ role, content }) => {
    if (!['user', 'assistant'].includes(role) || typeof content !== 'string' || !content.trim() || content.length > 60_000) throw new Error('invalid');
    return { role, content };
  });
  const response = await fetch(ai.url || 'https://api.anthropic.com/v1/messages', {
    method: 'POST', signal: AbortSignal.timeout(120_000),
    headers: { 'content-type': 'application/json', 'x-api-key': ai.key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: ai.model, max_tokens: 4096, system: system + '\n\nTâche : ' + tasks[task], messages: clean }),
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const answer = (await response.json()).content?.filter(part => part.type === 'text').map(part => part.text).join('\n');
  if (!answer) throw new Error('réponse vide');
  return answer;
}
