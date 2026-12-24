import {
  constants,
  createCipheriv,
  createPublicKey,
  publicEncrypt,
  randomBytes,
} from 'crypto';
import { isDeepStrictEqual } from 'util';
import { stringify } from 'yaml';
import { IdpError } from './errors';
import { FileMap, Platform, ResolvedProject, ResolvedService } from './types';
import { parseYaml } from './versions';

const KEYS = ['admin-password', 'app-password'];

/** The encrypted passwords of a database. Not created by "render": they are random. */
export function passwordFile(service: ResolvedService) {
  return `deploy/k8s/database/${service.name}-password.yaml`;
}

/** Creates a file with new passwords for each database that has none. */
export function createPasswords(
  resolved: ResolvedProject,
  existing: FileMap,
  platform: Platform,
): FileMap {
  const created: FileMap = new Map();
  for (const service of resolved.services.filter(s => s.database)) {
    const path = passwordFile(service);
    if (existing.has(path)) continue;
    if (!platform.sealCertificate) {
      throw new IdpError([
        'platform/cluster/sealed-secrets.pem is missing. Run scripts/get-seal-certificate.sh first.',
      ]);
    }
    const label = `${resolved.project.owner}/${service.fullName}-db`;
    const encrypted = Object.fromEntries(
      KEYS.map(key => [
        key,
        // Letters, digits, "-" and "_" only: safe in every script and address.
        seal(
          randomBytes(24).toString('base64url'),
          label,
          platform.sealCertificate!,
        ),
      ]),
    );
    created.set(
      path,
      `# Created by "idp secrets". Only the cluster can decrypt it.\n${stringify(
        sealedSecret(resolved, service, encrypted),
        { lineWidth: 0 },
      )}`,
    );
  }
  return created;
}

/** The file is deployed as it is, so it may contain nothing else. */
export function checkPasswords(resolved: ResolvedProject, files: FileMap) {
  const problems: string[] = [];
  for (const service of resolved.services.filter(s => s.database)) {
    const path = passwordFile(service);
    const found = parseYaml(files.get(path));
    const encrypted = found?.spec?.encryptedData;
    if (!files.has(path)) {
      problems.push(`${path}: file is missing. Run "idp secrets".`);
    } else if (
      !KEYS.every(key => /^[A-Za-z0-9+/]+=*$/.test(encrypted?.[key] ?? '-')) ||
      !isDeepStrictEqual(found, sealedSecret(resolved, service, encrypted))
    ) {
      problems.push(
        `${path}: not a password file of this project. Restore it from Git.`,
      );
    }
  }
  return problems;
}

function sealedSecret(
  { project }: ResolvedProject,
  service: ResolvedService,
  encrypted: Record<string, string>,
) {
  const name = `${service.fullName}-db`;
  return {
    apiVersion: 'bitnami.com/v1alpha1',
    kind: 'SealedSecret',
    metadata: { name, namespace: project.owner },
    spec: {
      encryptedData: Object.fromEntries(KEYS.map(key => [key, encrypted[key]])),
    },
  };
}

/**
 * The format of Sealed Secrets: a new AES key encrypts the text, and the
 * public key of the cluster encrypts the AES key. The label binds the result
 * to one namespace and name, so it cannot be copied to another team.
 * https://github.com/bitnami/sealed-secrets/blob/main/pkg/crypto/crypto.go
 */
export function seal(text: string, label: string, certificate: string): string {
  const key = randomBytes(32);
  const encryptedKey = publicEncrypt(
    {
      key: createPublicKey(certificate),
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
      oaepLabel: Buffer.from(label),
    },
    key,
  );
  const length = Buffer.alloc(2);
  length.writeUInt16BE(encryptedKey.length);
  // Each key is used once, so the format uses a nonce of zeros.
  const cipher = createCipheriv('aes-256-gcm', key, Buffer.alloc(12));
  return Buffer.concat([
    length,
    encryptedKey,
    cipher.update(text, 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64');
}
