import { Socket } from 'node:net';
import { config } from '../config';

export interface ScanResult { sain: boolean; detail: string }

/** Analyse antivirus via clamd (protocole INSTREAM). Obligatoire en recette et production. */
export async function scanClamAv(content: Buffer, host: string, port: number): Promise<ScanResult> {
  return new Promise((resolvePromise, reject) => {
    const socket = new Socket();
    let reply = '';
    socket.setTimeout(30_000, () => socket.destroy(new Error('Délai antivirus dépassé')));
    socket.on('data', chunk => { reply += chunk.toString(); });
    socket.on('error', reject);
    socket.on('close', () => {
      const text = reply.replace(/\0/g, '').trim();
      if (text.endsWith('OK')) resolvePromise({ sain: true, detail: 'clamav:OK' });
      else if (text.includes('FOUND')) resolvePromise({ sain: false, detail: `clamav:${text}` });
      else reject(new Error(`Réponse antivirus inattendue : ${text.slice(0, 100)}`));
    });
    socket.connect(port, host, () => {
      socket.write('zINSTREAM\0');
      for (let offset = 0; offset < content.length; offset += 64 * 1024) {
        const chunk = content.subarray(offset, offset + 64 * 1024);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(chunk.length);
        socket.write(size);
        socket.write(chunk);
      }
      socket.end(Buffer.alloc(4));
    });
  });
}

const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

/** Analyseur simulé, autorisé uniquement en développement et en test : reconnaît la signature EICAR. */
export function scanSimule(content: Buffer): ScanResult {
  return content.includes(Buffer.from(EICAR)) ? { sain: false, detail: 'simule:EICAR' } : { sain: true, detail: 'simule:OK' };
}

export function scan(content: Buffer) {
  const cfg = config();
  if (cfg.CLAMAV_HOST) return scanClamAv(content, cfg.CLAMAV_HOST, cfg.CLAMAV_PORT);
  if (cfg.NODE_ENV === 'development' || cfg.NODE_ENV === 'test') return Promise.resolve(scanSimule(content));
  return Promise.reject(new Error('Aucun antivirus configuré'));
}
